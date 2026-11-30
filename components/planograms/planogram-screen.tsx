// Planogram Detail's body (spec §5.2–5.3; Part 2 §4): published, draft or a
// past version, face by face (a table set as one combined view). The draft and
// the latest version are editable on the grid: tap to select, then drag,
// resize, use the corner discs (trash, pencil) or the keys; with no draft the first
// change starts one. One status row above the grid holds what applies of the version line,
// Draft | Published, the due date and the actions (UX audit U20); on a phone
// the corner bar (corner-bar.tsx) ends that row; + or a first change starts a draft.
// With nothing yet, Start planogram sits in the empty box (U19).

"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { can, type Holder } from "@/lib/access/can";
import type { PlanogramRow, PublishedVersion } from "@/lib/planograms/queries";
import { draftIssues } from "@/lib/planograms/rules";
import { combinedBlocks, singleBlock } from "@/lib/planograms/set-grid";
import type { DraftState, PlanogramScope, ProductLook } from "@/lib/planograms/types";
import type { PresenceDrag } from "@/lib/presence/merge";

import { AddProductDialog } from "./add-product-dialog";
import { AlsoHere } from "./also-here";
import { CornerBar } from "./corner-bar";
import type { Cell } from "./grid-builder";
import { itemsFromDraft, itemsFromSnapshot, startFace } from "./grid-items";
import { PastVersion } from "./past-version";
import { PlanogramBody } from "./planogram-body";
import { StartPlanogram } from "./start-planogram";
import { StatusRow } from "./status-row";
import { useAddProduct } from "./use-add-product";
import { useBuilder } from "./use-builder";
import { useFaceView } from "./use-face-view";
import { spotWords, usePlacementActions } from "./use-placement-actions";
import { useLiveDraft } from "./use-live-draft";
import { usePlanogramDraft } from "./use-planogram-draft";
import { useSelection } from "./use-selection";

type PlanogramScreenProps = {
  scope: PlanogramScope;
  row: PlanogramRow | null;
  latest: PublishedVersion | null;
  /** The latest version as published, before its Quick Adjust: what a draft starts from, so moves from Published are checked against it. */
  plain?: PublishedVersion | null;
  draft: DraftState | null;
  viewing: PublishedVersion | null;
  looks: Record<string, ProductLook>;
  highlightProductId: string | null;
  dueDate: string | null;
  today: string;
  /** The spots a published Quick Adjust put a different product on (`replacedSpots`): those tiles can't be moved from Published. */
  replacedSpots?: ReadonlySet<string>;
  /** Under the status row: the Quick Adjust lines (a server-rendered element from the page). */
  afterStatus?: React.ReactNode;
  /** Whose switches decide which controls show; the server checks them again. */
  member: Holder;
  /** The store this planogram is in: the live room is named from it. Without it the screen has no live room. */
  storeId?: string;
  /** The signed-in person, so their other tabs are left out of "Also here". */
  userId?: string;
};

export function PlanogramScreen({ scope, row, latest, plain, draft: pageDraft, viewing, looks, highlightProductId, dueDate, today, replacedSpots, afterStatus, member, storeId, userId }: PlanogramScreenProps) {
  const router = useRouter();
  const canDraft = can(member, "planograms.draft");
  // A draft is for those who may draft: without the switch the page reads as the published planogram only.
  const initialDraft = canDraft ? pageDraft : null;
  const { draft, status, save, adopt, takeIn, leave, refuse, note, onLeaveRef, onTakeRef, onSavedRef } = usePlanogramDraft(scope.fixtureId, initialDraft, () => router.refresh(), row?.version ?? null);
  const [view, setView] = useState<"draft" | "published">(initialDraft ? "draft" : "published");
  const { face, slideFrom, showFace, onSwipe } = useFaceView(scope, () => startFace(scope, (viewing ?? latest)?.placements ?? [], viewing ? null : initialDraft, highlightProductId));
  // The Add dialog, and the empty cell a tap opened it at (none from + or Enter: the first open spot).
  const [adding, setAdding] = useState<{ cell: Cell | null } | null>(null);

  const shownFaces = scope.isSet ? scope.faces : [face];
  const layout = scope.isSet ? combinedBlocks(scope) : singleBlock(face);
  const isEditing = draft !== null && view === "draft" && viewing === null;
  // The latest version is movable too: its first change starts a draft (Part 2 spec §4 "Draft").
  const canMove = canDraft && viewing === null && (isEditing || (draft === null && latest !== null));
  const placements = draft?.placements ?? [];
  const issues = isEditing ? draftIssues(placements, scope.faces) : new Map<string, string>();
  const items = isEditing ? itemsFromDraft(placements) : itemsFromSnapshot((viewing ?? latest)?.placements ?? [], looks, viewing === null, replacedSpots);
  const plainItems = !isEditing && !viewing && plain ? itemsFromSnapshot(plain.placements, looks) : undefined;
  const busy = status.kind === "saving";
  const isEmpty = !latest && !draft;
  const { selectedId, setSelectedId, sheetId, openSheet, select, onTile, editNumbers } = useSelection(isEditing, items);
  // Where this device's drag would land (from the grid); with the selection it is what the room's others see.
  const [landing, setLanding] = useState<PresenceDrag | null>(null);
  // The live room: drafts the server confirmed pass through it (use-live-draft.ts), and who else is here.
  const live = useLiveDraft({ storeId: storeId && !viewing ? storeId : null, fixtureId: scope.fixtureId, showDraft: canDraft, selfId: userId, selection: isEditing ? selectedId : null, drag: isEditing ? landing : null, takeIn, onSavedRef });

  const builder = useBuilder({
    fixtureId: scope.fixtureId,
    draft,
    // Ctrl+Z only on the draft being edited, never on Published or a past version.
    enabled: isEditing,
    expectedVersion: row?.version ?? null,
    save, adopt, refuse, onLeaveRef, onTakeRef,
    onStale: leave,
    // A draft this device started or another device's it adopted: either way it's now the one shown.
    onStarted: () => {
      setView("draft");
      openSheet(null);
    },
    describe: (fields) => spotWords(scope.faces, fields),
    // Read when an Undo or Redo lands, long after this render: `actions` is set by then.
    onGone: (id) => actions.gone(id),
    reveal: (fields) => {
      if (scope.isSet || fields.faceId === face.faceId) return null;
      showFace(fields.faceId);
      return scope.faces.find((f) => f.faceId === fields.faceId)?.label ?? null;
    },
  });

  // Draft and Published are different placements: the open sheet and the mark don't carry over.
  function showView(next: "draft" | "published") {
    setView(next);
    select(null);
  }

  const actions = usePlacementActions({ scope, face, layout, placements, items, plainItems, isEditing, canMove, selectedId, builder, setSelectedId, select, showFace, editNumbers, onAdd: (cell) => setAdding({ cell: cell ?? null }) });
  const add = useAddProduct({ scope, face, placements, items, isEditing, builder, select, showFace, note });

  const body = (
    <PlanogramBody
      scope={scope}
      face={face}
      shownFaces={shownFaces}
      layout={layout}
      items={items}
      issues={issues}
      isEditing={isEditing}
      selectedId={selectedId}
      setSelectedId={select}
      sheetId={sheetId}
      openSheet={openSheet}
      highlightProductId={highlightProductId}
      placements={placements}
      busy={busy}
      slideFrom={slideFrom}
      builder={actions.gridBuilder}
      onTile={onTile}
      onSwipe={onSwipe}
      onFace={showFace}
      onEdit={actions.edit}
      onRemove={actions.remove}
      onMoveToFace={actions.moveToFace}
      onInvalid={refuse}
      onReorder={actions.gridBuilder ? actions.reorder : undefined}
      peers={isEditing ? live.marks : undefined}
      onLanding={setLanding}
    />
  );

  if (viewing) {
    return (
      <PastVersion fixtureId={scope.fixtureId} latest={latest} number={viewing.number}>
        {body}
      </PastVersion>
    );
  }

  const canPublish = can(member, "planograms.publish");
  // A publisher without the draft switch still gets the ⋯ (the due date).
  const cornerBar = canDraft || canPublish ? (
    <CornerBar
      fixtureId={scope.fixtureId}
      row={row}
      editing={isEditing}
      draftVersion={draft?.planogramVersion ?? null}
      status={isEditing ? status : null}
      canAdd={canMove}
      onAdd={() => setAdding({ cell: null })}
      canPublish={canPublish}
      canUndo={builder.canUndo}
      canRedo={builder.canRedo}
      onUndo={() => void builder.undo()}
      onRedo={() => void builder.redo()}
      dueDate={dueDate}
      canSetDueDate={canPublish}
      // Published or discarded here: others in the room reload as they do when another device did it.
      onLeave={() => {
        if (draft) live.writeGone(draft.planogramVersion);
        leave();
      }}
      panelOpen={isEditing && sheetId !== null}
    />
  ) : null;

  return (
    <div className="flex flex-col gap-4">
      {isEmpty ? null : (
        <StatusRow fixtureId={scope.fixtureId} latest={latest} hasDraft={draft !== null} view={view} onView={showView} dueDate={dueDate} canSetDueDate={canPublish} today={today} status={isEditing ? status : null}>
          {cornerBar}
        </StatusRow>
      )}
      {storeId ? <AlsoHere people={live.people} status={live.status} /> : null}
      {afterStatus}
      {isEmpty ? (
        <div data-empty className="flex flex-col items-start gap-3 rounded-lg border border-dashed border-line p-8">
          <p className="text-lg font-semibold text-ink">No planogram yet</p>
          {canDraft ? <p className="text-sm text-ink-muted">A draft starts from what&apos;s on the floor now.</p> : null}
          {canDraft ? <StartPlanogram fixtureId={scope.fixtureId} row={row} /> : null}
        </div>
      ) : (
        body
      )}
      {canMove ? <AddProductDialog open={adding !== null} onOpenChange={(open) => !open && setAdding(null)} onPick={(product) => add.addProduct(product, adding?.cell)} tapped={adding?.cell != null} onCloseAutoFocus={add.focusAdded} /> : null}
      <p aria-live="polite" className="sr-only">
        {builder.announcement}
      </p>
    </div>
  );
}
