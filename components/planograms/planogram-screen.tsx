// Planogram Detail's body (spec §5.2–5.3; Part 2 §4): published, draft or a
// past version, face by face (a table set as one combined view). The draft and
// the latest version are editable on the grid: tap to select, then drag,
// resize, use the corner discs (trash, pencil) or the keys; with no draft the first
// change starts one. One status row above the grid holds what applies of the version line,
// Draft | Published, the due date and the actions (UX audit U20); on a phone
// the corner bar (corner-bar.tsx) ends that row; + or a first change starts a draft.
// With nothing yet, Start planogram sits in the empty box (U19). A draft waiting for review (0.7.5) is read-only here, under the
// review banner; whoever sent or closed a round tells the live room (awareness), and a refused save flips the editor too.

"use client";

import { WandSparkles } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { can, type Holder } from "@/lib/access/can";
import type { AiStatus } from "@/lib/ai/status";
import type { PlanogramRow, PublishedVersion } from "@/lib/planograms/queries";
import type { Round } from "@/lib/planograms/review";
import type { LatestRound, ReviewSignal } from "@/lib/planograms/review-signal";
import { draftIssues } from "@/lib/planograms/rules";
import { combinedBlocks, singleBlock } from "@/lib/planograms/set-grid";
import type { DraftState, PlanogramScope, ProductLook } from "@/lib/planograms/types";
import type { PresenceDrag } from "@/lib/presence/merge";

import { Button } from "@/components/ui/button";
import { AddProductDialog } from "./add-product-dialog";
import { AlsoHere } from "./also-here";
import { AutoBuildBar } from "./auto-build-bar";
import { AutoBuildSheet } from "./auto-build-sheet";
import { CornerBar } from "./corner-bar";
import type { Cell } from "./grid-builder";
import { itemsFromDraft, itemsFromSnapshot, startFace } from "./grid-items";
import { PastVersion } from "./past-version";
import { useReportDraftView } from "./print-link";
import { PlanogramBody } from "./planogram-body";
import { PublishDialog } from "./publish-dialog";
import { ReviewBanner } from "./review-banner";
import { StartPlanogram } from "./start-planogram";
import { ShortcutsDialog } from "./shortcuts-dialog";
import { StatusRow } from "./status-row";
import { useAddProduct } from "./use-add-product";
import { useAutoBuild } from "./use-auto-build";
import { useBuilder } from "./use-builder";
import { useBuilderKeys } from "./use-builder-keys";
import { useDuplicate } from "./use-duplicate";
import { useFaceView } from "./use-face-view";
import { spotWords, usePlacementActions } from "./use-placement-actions";
import { useLibrary } from "./use-library";
import { useLiveDraft } from "./use-live-draft";
import { usePlanogramDraft } from "./use-planogram-draft";
import { useReviewRefresh } from "./use-review-refresh";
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
  /** The newest round the server put on this page, any state (not only the one shown): what a peer's live signal is judged against. */
  latestRound?: LatestRound | null;
  /** The round to show over the draft: waiting for review, or the last one sent back (review-words.ts `shownRound`). */
  review?: Round | null;
  /** Server time (ISO), for the banner's "2 h ago". */
  now?: string;
  /** Something has been sent for review before: the ⋯ has Review history. */
  hasReviews?: boolean;
  /** What the AI buttons need (0.8.7): absent or "off" hides Auto-Build. */
  aiStatus?: AiStatus | null;
};

export function PlanogramScreen({ scope, row, latest, plain, draft: pageDraft, viewing, looks, highlightProductId, dueDate, today, replacedSpots, afterStatus, member, storeId, userId, latestRound = null, review = null, now, hasReviews = false, aiStatus = null }: PlanogramScreenProps) {
  const router = useRouter();
  const canDraft = can(member, "planograms.draft");
  // A draft is for those who may draft: without the switch the page reads as the published planogram only.
  const initialDraft = canDraft ? pageDraft : null;
  // Waiting for review: the draft shows, but nothing in it can change (the server refuses every write too).
  const locked = review?.state === "waiting";
  const { draft, status, save, settled, adopt, takeIn, leave, refuse, note, onLeaveRef, onTakeRef, onSavedRef } = usePlanogramDraft(scope.fixtureId, initialDraft, () => router.refresh(), row?.version ?? null, () => router.refresh());
  const [view, setView] = useState<"draft" | "published">(initialDraft ? "draft" : "published");
  const { face, slideFrom, showFace, onSwipe } = useFaceView(scope, () => startFace(scope, (viewing ?? latest)?.placements ?? [], viewing ? null : initialDraft, highlightProductId));
  // The Add dialog, and the empty cell a tap opened it at (none from + or Enter: the first open spot).
  const [adding, setAdding] = useState<{ cell: Cell | null } | null>(null);
  // Publish from the review banner (the corner bar's own Publish is gone while the draft waits).
  const [reviewPublishing, setReviewPublishing] = useState(false);
  const [helping, setHelping] = useState(false);
  // Auto-Build's sheet (kept mounted so it remembers the last ask) and the proposal laid over the draft.
  const [autoBuilding, setAutoBuilding] = useState(false);

  const shownFaces = scope.isSet ? scope.faces : [face];
  const layout = scope.isSet ? combinedBlocks(scope) : singleBlock(face);
  const isEditing = draft !== null && view === "draft" && viewing === null;
  // The header's Print button prints what is on screen: the draft when it is the view (print-link.tsx).
  useReportDraftView(isEditing);
  // The latest version is movable too: its first change starts a draft (Part 2 spec §4 "Draft").
  // What the grid lets a person change: nothing while the draft waits for review.
  const placements = draft?.placements ?? [];
  const issues = isEditing ? draftIssues(placements, scope.faces) : new Map<string, string>();
  const items = isEditing ? itemsFromDraft(placements) : itemsFromSnapshot((viewing ?? latest)?.placements ?? [], looks, viewing === null, replacedSpots);
  const auto = useAutoBuild({ fixtureId: scope.fixtureId, scope, baseItems: items, adopt, onSavedRef, onLeaveRef, onStarted: () => setView("draft"), onInReview: () => router.refresh(), hasDraft: draft !== null });
  // A proposal is a read-only overlay until it is accepted or discarded (Auto-Build spec §4.4).
  const proposing = auto.proposal !== null;
  const editable = isEditing && !locked && !proposing;
  const canMove = canDraft && viewing === null && !proposing && (editable || (draft === null && latest !== null));
  const plainItems = !isEditing && !viewing && plain ? itemsFromSnapshot(plain.placements, looks) : undefined;
  const busy = status.kind === "saving";
  const isEmpty = !latest && !draft && !proposing;
  const { selectedId, setSelectedId, sheetId, openSheet, select, onTile, editNumbers } = useSelection(editable, items);
  // Where this device's drag would land (from the grid); with the selection it is what the room's others see.
  const [landing, setLanding] = useState<PresenceDrag | null>(null);
  // The live room: drafts the server confirmed pass through it (use-live-draft.ts), and who else is here.
  // A peer says a round was sent or closed: reload to the server's word, once per (round, state), and at most once in REFRESH_GAP_MS.
  const onReview = useReviewRefresh(latestRound, () => router.refresh());
  const live = useLiveDraft({
    storeId: storeId && !viewing ? storeId : null,
    fixtureId: scope.fixtureId,
    showDraft: canDraft,
    selfId: userId,
    selection: isEditing ? selectedId : null,
    drag: isEditing ? landing : null,
    takeIn,
    onReview,
    known: latestRound,
    locked,
    onSavedRef,
  });

  // The round this screen shows, as the signal this device announces after it acts on it.
  const announce = (state: ReviewSignal["state"], round: Pick<Round, "id" | "createdAt"> | null = review) => {
    if (round) live.signalReview({ id: round.id, state, at: round.createdAt.getTime() });
  };

  const builder = useBuilder({
    fixtureId: scope.fixtureId,
    draft,
    // Ctrl+Z only on the draft being edited, never on Published or a past version.
    enabled: editable,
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

  const add = useAddProduct({ scope, face, placements, items, isEditing, builder, select, showFace, note });
  // Desktop: the products panel; with a product armed, a click on an open cell places it (use-library.tsx).
  const library = useLibrary({ canMove, addProduct: add.addProduct, focusAdded: add.focusAdded, select, faceId: face.faceId, placements, openDialog: (cell) => { add.remember(); setAdding({ cell }); } });
  const duplicate = useDuplicate({ scope, face, placements, items, isEditing, builder, select, showFace });
  useBuilderKeys({ enabled: library.extras, scope, face, items, selectedId, showFace, duplicate, onAdd: () => library.openAdd(), onHelp: () => setHelping(true) });
  const actions = usePlacementActions({ scope, face, layout, placements, items, plainItems, isEditing, canMove, selectedId, builder, setSelectedId, select, showFace, editNumbers, onDuplicate: library.extras ? duplicate : undefined, armed: library.armedMenu, onAdd: library.onCell, onAddAt: library.openAdd });

  const body = (
    <PlanogramBody
      scope={scope}
      face={face}
      shownFaces={shownFaces}
      layout={layout}
      items={auto.items ?? items}
      issues={issues}
      isEditing={editable}
      pastVersion={viewing !== null}
      selectedId={proposing ? auto.selectedKey : selectedId}
      setSelectedId={select}
      sheetId={sheetId}
      openSheet={openSheet}
      highlightProductId={highlightProductId}
      placements={placements}
      busy={busy}
      slideFrom={slideFrom}
      builder={actions.gridBuilder}
      onTile={(id) => (proposing ? auto.onTile(id) : void (library.disarm(), onTile(id)))}
      news={proposing ? auto.news : undefined}
      library={proposing ? null : library.panel}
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
  // Set on the floor: the mark belongs to the version it was made for, so a newer publish makes it false with no write (0.8.1).
  const floorSet = row?.floorSetVersion != null && row.floorSetVersion === row.publishedVersion && row.floorSetAt && row.floorSetByName ? { at: row.floorSetAt, by: row.floorSetByName } : null;
  // Published or discarded here: others in the room reload as they do when another device did it; a round that was waiting says it was published.
  function leaveDraft() {
    if (draft) live.writeGone(draft.planogramVersion);
    if (review?.state === "waiting") announce("published");
    leave();
  }
  // A publisher without the draft switch still gets the ⋯ (the due date).
  // tasks.manage alone still gets the ⋯ (Add task): a planogram to link needs a row.
  const addTaskHref = row && can(member, "tasks.manage") ? `/tasks/new?fixture=${scope.fixtureId}` : null;
  // Auto-Build: hidden while the AI is off for the app, on a past version and while the draft waits for review (spec §4.1).
  const aiOn = aiStatus !== null && aiStatus.state !== "off" && canDraft && !locked;
  const canAutoBuild = aiOn && canMove;
  const cornerBar = auto.proposal ? (
    <AutoBuildBar
      placed={auto.placed}
      leftOut={auto.leftOut}
      unmatched={auto.unmatched}
      note={auto.proposal.note}
      floorBase={!latest && !draft}
      message={auto.message}
      canAccept={auto.canAccept}
      accepting={auto.accepting}
      selectedName={auto.selectedName}
      onLeaveOut={() => auto.selectedKey && auto.leaveOut(auto.selectedKey)}
      onDiscard={auto.discard}
      onAccept={() => void auto.accept()}
    />
  ) : canDraft || canPublish || addTaskHref ? (
    <CornerBar
      fixtureId={scope.fixtureId}
      row={row}
      editing={isEditing}
      draftVersion={draft?.planogramVersion ?? null}
      status={isEditing ? status : null}
      canAdd={canMove}
      onAdd={() => library.openAdd()}
      onAutoBuild={canAutoBuild ? () => setAutoBuilding(true) : undefined}
      onShortcuts={library.extras ? () => setHelping(true) : undefined}
      onShowLibrary={library.hidden ? library.show : undefined}
      canPublish={canPublish}
      canUndo={builder.canUndo}
      canRedo={builder.canRedo}
      onUndo={() => void builder.undo()}
      onRedo={() => void builder.redo()}
      dueDate={dueDate}
      canSetDueDate={canPublish}
      onLeave={leaveDraft}
      panelOpen={editable && sheetId !== null}
      locked={locked}
      canSend={canDraft && !canPublish}
      // Every pending save has gone and the send carries the version it left: the review is of what is on screen.
      flush={async () => (await settled())?.planogramVersion ?? null}
      onSent={(sent) => {
        if (sent) announce("waiting", { id: sent.id, createdAt: new Date(sent.at) });
        router.refresh();
      }}
      hasReviews={hasReviews}
      addTaskHref={addTaskHref}
    />
  ) : null;

  return (
    <div className="flex flex-col gap-4">
      {isEmpty ? null : (
        <StatusRow fixtureId={scope.fixtureId} latest={latest} hasDraft={draft !== null} view={proposing ? "draft" : view} onView={(next) => (proposing ? undefined : showView(next))} dueDate={dueDate} canSetDueDate={canPublish} today={today} status={isEditing ? status : null} floorSet={floorSet}>
          {cornerBar}
        </StatusRow>
      )}
      {review && now && (canDraft || canPublish) ? (
        <ReviewBanner
          // A new round is a new banner: its dialogs and messages start clean.
          key={review.id}
          round={review}
          now={now}
          viewerId={userId}
          canPublish={canPublish}
          onPublish={() => setReviewPublishing(true)}
          onChanged={(state) => {
            if (state) announce(state);
            router.refresh();
          }}
        />
      ) : null}
      {storeId ? <AlsoHere people={live.people} status={live.status} /> : null}
      {afterStatus}
      {isEmpty ? (
        <div data-empty className="flex flex-col items-start gap-3 rounded-lg border border-dashed border-line p-8">
          <p className="text-lg font-semibold text-ink">No planogram yet</p>
          {canDraft ? <p className="text-sm text-ink-muted">A draft starts from what&apos;s on the floor now.</p> : null}
          {canDraft ? (
            <div className="flex flex-wrap items-center gap-2">
              <StartPlanogram fixtureId={scope.fixtureId} row={row} />
              {aiOn ? (
                <Button variant="secondary" icon aria-label="Auto-Build" onClick={() => setAutoBuilding(true)}>
                  <WandSparkles aria-hidden="true" strokeWidth={1.75} className="size-5" />
                </Button>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : (
        body
      )}
      {canMove ? <AddProductDialog open={adding !== null} onOpenChange={(open) => !open && setAdding(null)} onPick={(product) => add.addProduct(product, adding?.cell)} tapped={adding?.cell != null} onCloseAutoFocus={add.focusAdded} /> : null}
      {aiOn && aiStatus ? (
        <AutoBuildSheet
          open={autoBuilding}
          onOpenChange={setAutoBuilding}
          fixtureId={scope.fixtureId}
          faces={scope.faces}
          isSet={scope.isSet}
          currentFaceId={face.faceId}
          baseItems={items}
          status={aiStatus}
          onBuilt={(proposal, picks) => {
            setAutoBuilding(false);
            setView("draft");
            auto.begin(proposal, picks);
          }}
          onInReview={() => router.refresh()}
        />
      ) : null}
      {library.extras ? <ShortcutsDialog open={helping} onOpenChange={setHelping} /> : null}
      <PublishDialog open={reviewPublishing} onOpenChange={setReviewPublishing} fixtureId={scope.fixtureId} initialSummary={review?.sentNote ?? ""} onPublished={leaveDraft} />
      <p aria-live="polite" className="sr-only">
        {builder.announcement}
      </p>
    </div>
  );
}
