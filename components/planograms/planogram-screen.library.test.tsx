// The desktop products panel on the whole screen (0.7.8 K6, spec §4.1): Enter places at the first open spot, a click
// arms and the next click on an open cell places there, a tile click or Escape disarms, Hide / Show, `+` focuses the
// search, and nothing shows on a phone or tablet (no fine pointer), read-only or locked builder.

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { cloneElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { PublishedVersion } from "@/lib/planograms/queries";
import type { Round } from "@/lib/planograms/review";
import type { DraftState, PlacementView, PlanogramFace, PlanogramScope } from "@/lib/planograms/types";

const hook = vi.hoisted(() => ({
  draft: null as DraftState | null,
  save: (() => {}) as (...args: unknown[]) => unknown,
  leave: (() => {}) as () => void,
  note: (() => {}) as (message: string) => void,
}));
vi.mock("./use-planogram-draft", async (original) => ({
  ...(await original<typeof import("./use-planogram-draft")>()),
  usePlanogramDraft: () => ({
    draft: hook.draft,
    status: { kind: "idle" },
    save: (pending: unknown) => hook.save(typeof pending === "function" ? pending(hook.draft) : pending),
    adopt: (next: DraftState) => (hook.draft = next),
    leave: hook.leave,
    note: (message: string) => hook.note(message),
  }),
}));
const actions = vi.hoisted(() => ({ pickerSearch: vi.fn(), beginDraftAction: vi.fn(), startDraftAction: vi.fn() }));
vi.mock("@/app/(app)/planograms/actions", () => actions);
const router = vi.hoisted(() => ({ refresh: vi.fn(), push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("next/link", () => ({ default: ({ href, children, ...props }: React.ComponentProps<"a">) => <a href={href} {...props}>{children}</a> }));
const media = vi.hoisted(() => ({ desktop: true }));
vi.mock("@/components/store-map/use-media-query", () => ({ PHONE_QUERY: "", useMediaQuery: (query: string) => media.desktop && query.includes("pointer: fine") }));

import { EVERYTHING } from "@/lib/access/test-guard";
import { LIBRARY_KEY, resetLibraryShown } from "./use-library-shown";
import { PlanogramScreen } from "./planogram-screen";

const front: PlanogramFace = { faceId: "00000000-0000-4000-8000-000000000001", fixtureId: "r", fixtureName: "Rack 1", fixtureType: "rack", side: "front", setSide: null, label: "Front", columns: 4, rows: 3 };
const scope: PlanogramScope = { fixtureId: "r", fixtureName: "Rack 1", isSet: false, faces: [front] };
const cells = { col: 0, row: 0, colSpan: 2, rowSpan: 1, presentation: "folded" as const, pieceCount: 4 };
const pant: PlacementView = { ...cells, id: "d1", faceId: front.faceId, productId: "pant", productName: "Pant", styleNumber: "P-1", version: 1, depth: 0, imageKey: null, categoryName: "Denim" };
const tee: PlacementView = { ...pant, id: "d2", productId: "tee", productName: "Tee", styleNumber: "T-1", col: 2, row: 1 };
const teeFit = { id: "tee", name: "Tee", styleNumber: "T-1", footprints: { folded: { columns: 2, rows: 1 }, side_hung: { columns: 2, rows: 1 }, face_out: { columns: 2, rows: 1 } } };
const published: PublishedVersion = {
  number: 1,
  publishedAt: new Date("2026-10-08T12:00:00Z"),
  publishedByName: "Van",
  summary: null,
  placements: [{ ...cells, faceId: front.faceId, faceLabel: "Front", side: "front", fixtureId: "r", fixtureName: "Rack 1", productId: "pant", productName: "Pant", styleNumber: "P-1" }],
};
const draftOf = (...placements: PlacementView[]): DraftState => ({ planogramVersion: 3, placements });

function screenWith(latest: PublishedVersion | null, draft: DraftState | null, member = EVERYTHING, shown: PlanogramScope = scope) {
  hook.draft = draft;
  return <PlanogramScreen member={member} scope={shown} row={null} latest={latest} draft={draft} viewing={null} looks={{}} highlightProductId={null} dueDate={null} today="2026-10-11" />;
}

// 4 units across, drawn 80 px wide: 20 px a unit, a row is 40 px. Column 2 / row 1 is (50, 50); column 3 / row 2 is (70, 90).
const sized = () =>
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ x: 0, y: 0, left: 0, top: 0, right: 80, bottom: 120, width: 80, height: 120, toJSON: () => ({}) } as DOMRect);
const block = () => document.querySelector<HTMLElement>("[data-block]")!;
function tapAt(x: number, y: number) {
  fireEvent.pointerDown(block(), { pointerType: "mouse", button: 0, clientX: x, clientY: y });
  fireEvent.pointerUp(block(), { pointerType: "mouse", clientX: x, clientY: y });
  fireEvent.click(block(), { clientX: x, clientY: y });
}
const saveOk = (placements: PlacementView[], id: string) => {
  hook.save = vi.fn(() => {
    hook.draft = { planogramVersion: 4, placements };
    return Promise.resolve({ saved: true, id, draft: hook.draft });
  });
};


const row = (name: RegExp) => screen.findByRole("button", { name });

describe("PlanogramScreen products panel", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    localStorage.setItem(LIBRARY_KEY, "shown");
    resetLibraryShown();
    media.desktop = true;
    hook.draft = null;
    hook.save = vi.fn();
    hook.leave = vi.fn();
    hook.note = vi.fn();
    actions.pickerSearch.mockResolvedValue([teeFit]);
    sized();
  });
  afterEach(() => vi.restoreAllMocks());

  it("shows beside an editable grid on a desktop", async () => {
    render(screenWith(published, draftOf(pant)));
    expect(screen.getByRole("complementary", { name: "Products" })).toBeInTheDocument();
    expect(await row(/^Tee/)).toBeInTheDocument();
  });

  it("is not there without a fine pointer at 1024 px, on the read-only published view, or without the draft switch", () => {
    media.desktop = false;
    const { unmount } = render(screenWith(published, draftOf(pant)));
    expect(screen.queryByRole("complementary", { name: "Products" })).toBeNull();
    unmount();
    media.desktop = true;
    render(screenWith(published, null, { switches: ["view"] }));
    expect(screen.queryByRole("complementary", { name: "Products" })).toBeNull();
  });

  it("Enter on a row places it at the first open spot and selects the tile", async () => {
    saveOk([pant, { ...tee, row: 0 }], "d2");
    const user = userEvent.setup();
    render(screenWith(published, draftOf(pant)));
    (await row(/^Tee/)).focus();
    await user.keyboard("{Enter}");
    await waitFor(() => expect(hook.save).toHaveBeenCalledTimes(1));
    expect(hook.save).toHaveBeenCalledWith({ kind: "add", productId: "tee", fields: expect.objectContaining({ col: 2, row: 0 }) });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("a click arms it, and the next click on an open cell places it there", async () => {
    saveOk([pant, tee], "d2");
    const user = userEvent.setup();
    render(screenWith(published, draftOf(pant)));
    await user.click(await row(/^Tee/));
    expect(screen.getByText("Click an open spot for Tee · Esc to cancel")).toBeInTheDocument();
    tapAt(50, 50);
    await waitFor(() => expect(hook.save).toHaveBeenCalledTimes(1));
    expect(hook.save).toHaveBeenCalledWith({ kind: "add", productId: "tee", fields: expect.objectContaining({ col: 2, row: 1 }) });
    expect(screen.queryByRole("dialog")).toBeNull();
    // Placed once, then disarmed.
    await waitFor(() => expect(screen.queryByText(/Click an open spot/)).toBeNull());
  });

  it("where the armed product cannot go it takes the nearest open spot and says so", async () => {
    saveOk([pant, { ...tee, row: 0 }], "d2");
    const user = userEvent.setup();
    render(screenWith(published, draftOf(pant)));
    await user.click(await row(/^Tee/));
    tapAt(70, 90);
    await waitFor(() => expect(hook.note).toHaveBeenCalledWith("Placed at the nearest open spot"));
  });

  it("Escape disarms: the next click on an open cell opens Add as before", async () => {
    const user = userEvent.setup();
    render(screenWith(published, draftOf(pant)));
    await user.click(await row(/^Tee/));
    await user.keyboard("{Escape}");
    expect(screen.queryByText(/Click an open spot/)).toBeNull();
    tapAt(50, 50);
    expect(await screen.findByRole("dialog", { name: "Add product" })).toBeInTheDocument();
    expect(hook.save).not.toHaveBeenCalled();
  });

  it("a click on a tile disarms it and selects the tile", async () => {
    const user = userEvent.setup();
    render(screenWith(published, draftOf(pant)));
    await user.click(await row(/^Tee/));
    await user.click(screen.getByRole("button", { name: /^Pant, / }));
    expect(screen.queryByText(/Click an open spot/)).toBeNull();
    expect(screen.getByRole("button", { name: /^Pant, / })).toHaveAttribute("aria-pressed", "true");
    expect(hook.save).not.toHaveBeenCalled();
  });

  it("arming clears the selection, so the next click on an open cell places instead of deselecting", async () => {
    saveOk([pant, tee], "d2");
    const user = userEvent.setup();
    render(screenWith(published, draftOf(pant)));
    await user.click(screen.getByRole("button", { name: /^Pant, / }));
    await user.click(await row(/^Tee/));
    expect(screen.getByRole("button", { name: /^Pant, / })).toHaveAttribute("aria-pressed", "false");
    tapAt(50, 50);
    await waitFor(() => expect(hook.save).toHaveBeenCalledTimes(1));
  });

  it("Hide products removes the panel and the corner bar offers Show products, remembered", async () => {
    const user = userEvent.setup();
    render(screenWith(published, draftOf(pant)));
    await user.click(screen.getByRole("button", { name: "Hide products" }));
    expect(screen.queryByRole("complementary", { name: "Products" })).toBeNull();
    expect(localStorage.getItem(LIBRARY_KEY)).toBe("hidden");
    await user.click(screen.getByRole("button", { name: "Show products" }));
    expect(screen.getByRole("complementary", { name: "Products" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Show products" })).toBeNull();
  });

  it("+ focuses the search while the panel shows, and opens the dialog when it is hidden", async () => {
    const user = userEvent.setup();
    render(screenWith(published, draftOf(pant)));
    await user.click(screen.getByRole("button", { name: "Add product" }));
    expect(screen.getByLabelText("Find a product")).toHaveFocus();
    expect(screen.queryByRole("dialog")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Hide products" }));
    await user.click(screen.getByRole("button", { name: "Add product" }));
    expect(await screen.findByRole("dialog", { name: "Add product" })).toBeInTheDocument();
  });

  it("right-click Add product here, with a product armed, focuses the search and places nothing (panel shown)", async () => {
    const user = userEvent.setup();
    render(screenWith(published, draftOf(pant)));
    await user.click(await row(/^Tee/));
    fireEvent.contextMenu(block(), { clientX: 50, clientY: 50 });
    await user.click(screen.getByRole("menuitem", { name: "Add product here" }));
    expect(hook.save).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog", { name: "Add product" })).toBeNull();
    expect(screen.getByLabelText("Find a product")).toHaveFocus();
  });

  it("right-click Add product here opens the Add dialog when the panel is hidden", async () => {
    const user = userEvent.setup();
    render(screenWith(published, draftOf(pant)));
    await user.click(screen.getByRole("button", { name: "Hide products" }));
    fireEvent.contextMenu(block(), { clientX: 50, clientY: 50 });
    await user.click(screen.getByRole("menuitem", { name: "Add product here" }));
    expect(await screen.findByRole("dialog", { name: "Add product" })).toBeInTheDocument();
    expect(hook.save).not.toHaveBeenCalled();
  });

  it("Add product here remembers the cell: the next Enter on a row places there, not at the first open spot", async () => {
    saveOk([pant, tee], "d2");
    const user = userEvent.setup();
    render(screenWith(published, draftOf(pant)));
    const tile = await row(/^Tee/);
    fireEvent.contextMenu(block(), { clientX: 50, clientY: 50 });
    await user.click(screen.getByRole("menuitem", { name: "Add product here" }));
    expect(hook.save).not.toHaveBeenCalled();
    tile.focus();
    await user.keyboard("{Enter}");
    await waitFor(() => expect(hook.save).toHaveBeenCalledTimes(1));
    expect(hook.save).toHaveBeenCalledWith({ kind: "add", productId: "tee", fields: expect.objectContaining({ col: 2, row: 1 }) });
  });

  it("Add product here, then a click on a row places at the cell instead of arming", async () => {
    saveOk([pant, tee], "d2");
    const user = userEvent.setup();
    render(screenWith(published, draftOf(pant)));
    const tile = await row(/^Tee/);
    fireEvent.contextMenu(block(), { clientX: 50, clientY: 50 });
    await user.click(screen.getByRole("menuitem", { name: "Add product here" }));
    await user.click(tile);
    await waitFor(() => expect(hook.save).toHaveBeenCalledTimes(1));
    expect(hook.save).toHaveBeenCalledWith({ kind: "add", productId: "tee", fields: expect.objectContaining({ col: 2, row: 1 }) });
  });

  it("Escape forgets the remembered cell: Enter on a row goes to the first open spot", async () => {
    saveOk([pant, { ...tee, row: 0 }], "d2");
    const user = userEvent.setup();
    render(screenWith(published, draftOf(pant)));
    const tile = await row(/^Tee/);
    fireEvent.contextMenu(block(), { clientX: 50, clientY: 50 });
    await user.click(screen.getByRole("menuitem", { name: "Add product here" }));
    await user.keyboard("{Escape}");
    tile.focus();
    await user.keyboard("{Enter}");
    await waitFor(() => expect(hook.save).toHaveBeenCalledTimes(1));
    expect(hook.save).toHaveBeenCalledWith({ kind: "add", productId: "tee", fields: expect.objectContaining({ col: 2, row: 0 }) });
  });

  it("switching face forgets the remembered cell", async () => {
    const back: PlanogramFace = { ...front, faceId: "00000000-0000-4000-8000-000000000002", side: "back", label: "Back" };
    saveOk([pant, { ...tee, row: 0 }], "d2");
    const user = userEvent.setup();
    render(screenWith(published, draftOf(pant), EVERYTHING, { ...scope, faces: [front, back] }));
    const tile = await row(/^Tee/);
    fireEvent.contextMenu(block(), { clientX: 50, clientY: 50 });
    await user.click(screen.getByRole("menuitem", { name: "Add product here" }));
    await user.click(screen.getByRole("button", { name: "Back" }));
    await user.click(screen.getByRole("button", { name: "Front" }));
    tile.focus();
    await user.keyboard("{Enter}");
    await waitFor(() => expect(hook.save).toHaveBeenCalledTimes(1));
    expect(hook.save).toHaveBeenCalledWith({ kind: "add", productId: "tee", fields: expect.objectContaining({ col: 2, row: 0 }) });
  });

  it("hiding the panel lets the armed product go: showing it again leaves nothing armed", async () => {
    const user = userEvent.setup();
    render(screenWith(published, draftOf(pant)));
    await user.click(await row(/^Tee/));
    await user.click(screen.getByRole("button", { name: "Hide products" }));
    await user.click(screen.getByRole("button", { name: "Show products" }));
    expect(screen.queryByText(/Click an open spot/)).toBeNull();
  });

  it("a draft that becomes locked lets the armed product go: unlocked again, nothing is armed", async () => {
    const user = userEvent.setup();
    const el = screenWith(published, draftOf(pant));
    const { rerender } = render(el);
    await user.click(await row(/^Tee/));
    expect(screen.getByText(/Click an open spot/)).toBeInTheDocument();
    const waiting = { id: "r1", planogramId: "p1", adjustmentId: null, state: "waiting", draftVersion: 3, sentBy: "jo", sentByName: "Jo", sentNote: null, decidedBy: null, decidedByName: null, decidedNote: null, decidedAt: null, draftEnded: false, publishedNumber: null, version: 1, createdAt: new Date("2026-12-01T10:00:00Z") } as Round;
    rerender(cloneElement(el, { review: waiting }));
    expect(screen.queryByText(/Click an open spot/)).toBeNull();
    rerender(cloneElement(el, { review: null }));
    expect(screen.queryByText(/Click an open spot/)).toBeNull();
  });
});
