// The face switcher, grid, product cards and the product sheet. Its own
// component, not nested in the screen: a nested one remounts on every render
// and drops focus and typed values. The screen decides what a tap does and
// holds the builder; this lays it out.

"use client";

import type { PeerMark } from "@/lib/presence/marks";
import type { PresenceDrag } from "@/lib/presence/merge";
import type { GridLayout } from "@/lib/planograms/set-grid";
import type { PlacementFields, PlacementView, PlanogramFace, PlanogramScope } from "@/lib/planograms/types";

import { FaceSwitcher } from "./face-switcher";
import type { GridItem } from "./grid-items";
import { LayerList } from "./layer-list";
import { PlacementList } from "./placement-list";
import { PlacementEditor } from "./placement-panel";
import { PriceSummary } from "./price-summary";
import { PlanogramGrid, type GridBuilder } from "./planogram-grid";
import { ProductSheet } from "./product-sheet";
import type { CommitResult } from "./use-builder";
import type { Edges } from "./use-scroll-edges";

type PlanogramBodyProps = {
  scope: PlanogramScope;
  face: PlanogramFace;
  shownFaces: readonly PlanogramFace[];
  layout: GridLayout;
  items: readonly GridItem[];
  issues: ReadonlyMap<string, string>;
  isEditing: boolean;
  /** An older published version is on screen: its prices are today's, not that day's. */
  pastVersion?: boolean;
  selectedId: string | null;
  setSelectedId: (id: string | null) => void;
  sheetId: string | null;
  openSheet: (id: string | null) => void;
  highlightProductId: string | null;
  placements: readonly PlacementView[];
  busy: boolean;
  /** Which side a newly shown face slides in from; null on first paint. */
  slideFrom: "left" | "right" | null;
  builder?: GridBuilder;
  onTile: (id: string) => void;
  onSwipe?: (gesture: { dx: number; dy: number; edges: Edges }) => void;
  onFace: (faceId: string) => void;
  /** The panel's numbers, saved as they change: whether they were, and why not. */
  onEdit: (placement: PlacementView, fields: PlacementFields) => Promise<CommitResult>;
  onRemove: (placement: PlacementView) => void;
  /** The panel's face picker: resolves to the refusal to show there, or null. */
  onMoveToFace: (placement: PlacementView, faceId: string) => Promise<string | null>;
  /** The panel closed holding a value that is not valid: said on the status line. */
  onInvalid?: (message: string) => void;
  /** Move forward / Move back on a shared rail; absent where nothing may move. */
  onReorder?: (item: GridItem, direction: "forward" | "back") => void;
  /** Other people's selection and drag (live room), and where this device's drag would land. */
  peers?: readonly PeerMark[];
  onLanding?: (spot: PresenceDrag | null) => void;
  /** The desktop products panel (library-panel.tsx): a third column on its left. */
  library?: React.ReactNode;
  /** Auto-Build's proposal: new tiles per face, said in the face switcher. */
  news?: ReadonlyMap<string, number>;
};

export function PlanogramBody({
  scope,
  face,
  shownFaces,
  layout,
  items,
  issues,
  isEditing,
  pastVersion = false,
  selectedId,
  setSelectedId,
  sheetId,
  openSheet,
  highlightProductId,
  placements,
  busy,
  slideFrom,
  builder,
  onTile,
  onSwipe,
  onFace,
  onEdit,
  onRemove,
  onMoveToFace,
  onInvalid,
  onReorder,
  peers,
  onLanding,
  library = null,
  news,
}: PlanogramBodyProps) {
  const orphans = isEditing ? items.filter((i) => !scope.faces.some((f) => f.faceId === i.faceId)) : [];

  // A card marks its tile and brings it into view; an orphan has no tile, so its card opens the sheet to remove it.
  function fromCard(id: string) {
    setSelectedId(id);
    if (orphans.some((o) => o.id === id)) return openSheet(id);
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    requestAnimationFrame(() =>
      document.querySelector(`[data-placement="${CSS.escape(id)}"]`)?.scrollIntoView({ block: "nearest", inline: "center", behavior: reduce ? "auto" : "smooth" }),
    );
  }

  const sheetItem = sheetId ? (items.find((i) => i.id === sheetId) ?? null) : null;
  const sheetPlacement = sheetId ? (placements.find((p) => p.id === sheetId) ?? null) : null;

  return (
    <>
      {scope.isSet ? null : <FaceSwitcher faces={scope.faces} value={face.faceId} onChange={onFace} news={news} />}
      <div className={`grid gap-6 md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]${library ? " lg:grid-cols-[14rem_minmax(0,1fr)_18rem]" : ""}`}>
        {library}
        <PlanogramGrid
          layout={layout}
          items={items.filter((i) => shownFaces.some((f) => f.faceId === i.faceId))}
          label={`${scope.fixtureName}, ${scope.isRun ? "run" : scope.isSet ? "table set" : face.label}`}
          selectedId={selectedId}
          highlightProductId={highlightProductId}
          issues={issues}
          onSelect={onTile}
          slideFrom={slideFrom}
          onSwipe={onSwipe}
          builder={builder}
          editing={isEditing}
          peers={peers}
          onLanding={onLanding}
        />
        <div className="flex flex-col gap-4">
          <ProductSheet open={sheetId !== null} item={sheetItem} face={scope.faces.find((f) => f.faceId === sheetItem?.faceId) ?? null} onClose={() => (isEditing ? setSelectedId(null) : openSheet(null))}>
            {isEditing && sheetId !== null ? (
              <div data-placement-editor>
                <PlacementEditor
                  placement={sheetPlacement}
                  isGone={sheetPlacement === null}
                  faces={scope.faces}
                  others={placements}
                  busy={busy}
                  // Done with this tile: a phone's selection bar hides Publish until it's cleared.
                  onClose={() => setSelectedId(null)}
                  onSave={onEdit}
                  onRemove={onRemove}
                  onMoveToFace={onMoveToFace}
                  onInvalid={onInvalid}
                />
              </div>
            ) : null}
            {sheetItem ? <LayerList item={sheetItem} items={items} onPick={onTile} onReorder={onReorder} busy={busy} /> : null}
          </ProductSheet>
          <PriceSummary items={items} faces={scope.faces} pastVersion={pastVersion} />
          <PlacementList faces={shownFaces} items={items} orphans={orphans} issues={issues} highlightProductId={highlightProductId} selectedId={selectedId} onSelect={fromCard} />
        </div>
      </div>
    </>
  );
}
