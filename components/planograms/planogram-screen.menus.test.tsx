// The right-click menus on the whole screen (0.7.8 K8, spec 4.2): the tile menu on a draft being edited on a desktop, and
// the browser's own menu everywhere else: a draft waiting for review, the published view, a past version, a viewer, a
// touch or tablet window. The menu's items themselves are planogram-grid.menus.test.tsx.

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { PublishedVersion } from "@/lib/planograms/queries";
import type { Round } from "@/lib/planograms/review";
import type { DraftState, PlacementView, PlanogramFace, PlanogramScope } from "@/lib/planograms/types";

const hook = vi.hoisted(() => ({
  draft: null as DraftState | null,
  save: (() => {}) as (...args: unknown[]) => unknown,
}));
vi.mock("./use-planogram-draft", async (original) => ({
  ...(await original<typeof import("./use-planogram-draft")>()),
  usePlanogramDraft: () => ({
    draft: hook.draft,
    status: { kind: "idle" },
    save: (pending: unknown) => hook.save(typeof pending === "function" ? pending(hook.draft) : pending),
    adopt: (next: DraftState) => (hook.draft = next),
    leave: () => {},
    note: () => {},
  }),
}));
const actions = vi.hoisted(() => ({ pickerSearch: vi.fn(), beginDraftAction: vi.fn(), startDraftAction: vi.fn() }));
vi.mock("@/app/(app)/planograms/actions", () => actions);
vi.mock("@/app/(app)/planograms/review-actions", () => ({ previewDraftAction: async () => null, sendForReviewAction: async () => null, withdrawReviewAction: async () => null, requestChangesAction: async () => null, reviewHistoryAction: async () => [] }));
const router = vi.hoisted(() => ({ refresh: vi.fn(), push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("next/link", () => ({ default: ({ href, children, ...props }: React.ComponentProps<"a">) => <a href={href} {...props}>{children}</a> }));
const media = vi.hoisted(() => ({ desktop: true }));
vi.mock("@/components/store-map/use-media-query", () => ({ PHONE_QUERY: "", useMediaQuery: (query: string) => media.desktop && query.includes("pointer: fine") }));

import { EVERYTHING } from "@/lib/access/test-guard";
import { PlanogramScreen } from "./planogram-screen";
import { LIBRARY_KEY, resetLibraryShown } from "./use-library-shown";

const front: PlanogramFace = { faceId: "00000000-0000-4000-8000-000000000001", fixtureId: "r", fixtureName: "Rack 1", fixtureType: "rack", side: "front", setSide: null, label: "Front", columns: 4, rows: 3 };
const scope: PlanogramScope = { fixtureId: "r", fixtureName: "Rack 1", isSet: false, faces: [front] };
const cells = { col: 0, row: 0, colSpan: 2, rowSpan: 1, presentation: "folded" as const, pieceCount: 4 };
const pant: PlacementView = { ...cells, id: "d1", faceId: front.faceId, productId: "pant", productName: "Pant", styleNumber: "P-1", version: 1, depth: 0, imageKey: null, categoryName: "Denim" };
const published: PublishedVersion = {
  number: 1,
  publishedAt: new Date("2026-10-08T12:00:00Z"),
  publishedByName: "Van",
  summary: null,
  placements: [{ ...cells, faceId: front.faceId, faceLabel: "Front", side: "front", fixtureId: "r", fixtureName: "Rack 1", productId: "pant", productName: "Pant", styleNumber: "P-1" }],
};
const draftOf = (...placements: PlacementView[]): DraftState => ({ planogramVersion: 3, placements });
const waiting: Round = {
  id: "r1", planogramId: "p1", adjustmentId: null, state: "waiting", draftVersion: 3, sentBy: "jo", sentByName: "Jo", sentNote: null, decidedBy: null, decidedByName: null, decidedNote: null, decidedAt: null,
  draftEnded: false, publishedNumber: null, version: 1, createdAt: new Date("2026-12-01T10:00:00Z"),
};

function screenWith(over: Partial<React.ComponentProps<typeof PlanogramScreen>> = {}) {
  const draft = "draft" in over ? over.draft! : draftOf(pant);
  hook.draft = draft;
  return <PlanogramScreen member={EVERYTHING} scope={scope} row={null} latest={published} draft={draft} viewing={null} looks={{}} highlightProductId={null} dueDate={null} today="2026-12-01" now="2026-12-01T12:00:00Z" {...over} />;
}
const tile = () => screen.getByRole("button", { name: /^Pant, / });

describe("PlanogramScreen right-click menus", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    localStorage.setItem(LIBRARY_KEY, "hidden");
    resetLibraryShown();
    media.desktop = true;
    hook.save = vi.fn();
    actions.pickerSearch.mockResolvedValue([]);
  });
  afterEach(() => vi.restoreAllMocks());

  it("on a desktop draft the tile menu opens, and Duplicate adds a copy through the add path", async () => {
    const copy: PlacementView = { ...pant, id: "d9", col: 2 };
    hook.save = vi.fn(() => {
      hook.draft = draftOf(pant, copy);
      return Promise.resolve({ saved: true, id: "d9", draft: hook.draft });
    });
    render(screenWith());
    fireEvent.contextMenu(tile());
    expect(screen.getByRole("menuitem", { name: /Remove/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("menuitem", { name: /Duplicate/ }));
    await waitFor(() => expect(hook.save).toHaveBeenCalledWith({ kind: "add", productId: "pant", fields: expect.objectContaining({ col: 2, row: 0, colSpan: 2, pieceCount: 4 }) }));
  });

  it("a draft waiting for review shows no menu", () => {
    render(screenWith({ review: waiting }));
    fireEvent.contextMenu(tile());
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("the published view with no draft shows no menu", () => {
    render(screenWith({ draft: null }));
    fireEvent.contextMenu(tile());
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("a past version shows no menu", () => {
    render(screenWith({ draft: null, viewing: { ...published, number: 0 } }));
    fireEvent.contextMenu(tile());
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("someone without the draft switch gets no menu", () => {
    render(screenWith({ draft: null, member: { switches: ["view"] } }));
    fireEvent.contextMenu(tile());
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("a window without a fine pointer gets no menu", () => {
    media.desktop = false;
    render(screenWith());
    fireEvent.contextMenu(tile());
    expect(screen.queryByRole("menu")).toBeNull();
  });
});
