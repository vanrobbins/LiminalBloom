// The builder's desktop keys on the whole screen (0.7.8 K7, spec §4.3-4.4): Ctrl+D duplicates the selected tile beside
// it in one add, A and ? and [ ], the shortcuts dialog and its ⋯ item, and nothing on a phone, tablet or read-only grid.

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { PublishedVersion } from "@/lib/planograms/queries";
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
const back: PlanogramFace = { ...front, faceId: "00000000-0000-4000-8000-000000000002", side: "back", label: "Back" };
const scope: PlanogramScope = { fixtureId: "r", fixtureName: "Rack 1", isSet: false, faces: [front, back] };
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

function screenWith(latest: PublishedVersion | null, draft: DraftState | null, member = EVERYTHING) {
  hook.draft = draft;
  return <PlanogramScreen member={member} scope={scope} row={null} latest={latest} draft={draft} viewing={null} looks={{}} highlightProductId={null} dueDate={null} today="2026-10-11" />;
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



describe("PlanogramScreen builder keys", () => {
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

  it("Ctrl+D duplicates the selected tile to its right, same fields, in one add", async () => {
    const copy: PlacementView = { ...pant, id: "d9", col: 2 };
    saveOk([pant, copy], "d9");
    const user = userEvent.setup();
    render(screenWith(published, draftOf(pant)));
    await user.click(screen.getByRole("button", { name: /^Pant, / }));
    await user.keyboard("{Control>}d{/Control}");
    await waitFor(() => expect(hook.save).toHaveBeenCalledTimes(1));
    expect(hook.save).toHaveBeenCalledWith({ kind: "add", productId: "pant", fields: { faceId: front.faceId, presentation: "folded", col: 2, row: 0, colSpan: 2, rowSpan: 1, pieceCount: 4 } });
    expect(await screen.findByText(/^Duplicated Pant at /)).toBeInTheDocument();
  });

  it("with no room anywhere it says so and saves nothing", async () => {
    const full = [0, 1, 2].flatMap((row) => [0, 2].map((col): PlacementView => ({ ...pant, id: `f${row}${col}`, col, row, faceId: front.faceId })));
    const backFull = [0, 1, 2].flatMap((row) => [0, 2].map((col): PlacementView => ({ ...pant, id: `b${row}${col}`, col, row, faceId: back.faceId })));
    const user = userEvent.setup();
    render(screenWith(published, draftOf(...full, ...backFull)));
    await user.click(screen.getAllByRole("button", { name: /^Pant, / })[0]);
    await user.keyboard("{Control>}d{/Control}");
    expect(await screen.findByText("No open spot fits another Pant. Make room, then try again.")).toBeInTheDocument();
    expect(hook.save).not.toHaveBeenCalled();
  });

  it("the selected tile names its keys", async () => {
    const user = userEvent.setup();
    render(screenWith(published, draftOf(pant)));
    const tile = screen.getByRole("button", { name: /^Pant, / });
    expect(tile).not.toHaveAttribute("aria-keyshortcuts");
    await user.click(tile);
    expect(tile).toHaveAttribute("aria-keyshortcuts", "Delete Enter Control+D");
  });

  it("? opens the shortcuts dialog, and so does the ⋯ item", async () => {
    const user = userEvent.setup();
    render(screenWith(published, draftOf(pant)));
    await user.keyboard("?");
    expect(await screen.findByRole("dialog", { name: "Keyboard shortcuts" })).toHaveTextContent("Ctrl + D");
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    screen.getByRole("button", { name: "More actions" }).focus();
    await user.keyboard("{Enter}");
    await user.click(await screen.findByRole("menuitem", { name: "Keyboard shortcuts" }));
    expect(await screen.findByRole("dialog", { name: "Keyboard shortcuts" })).toBeInTheDocument();
  });

  it("A focuses the panel's search without typing the letter; with the panel hidden it opens the Add dialog", async () => {
    const user = userEvent.setup();
    render(screenWith(published, draftOf(pant)));
    await user.keyboard("a");
    expect(screen.getByLabelText("Find a product")).toHaveFocus();
    expect(screen.getByLabelText("Find a product")).toHaveValue("");
    await user.click(screen.getByRole("button", { name: "Hide products" }));
    await user.keyboard("a");
    expect(await screen.findByRole("dialog", { name: "Add product" })).toBeInTheDocument();
  });

  it("] shows the next face and [ the previous", async () => {
    const user = userEvent.setup();
    render(screenWith(published, draftOf(pant)));
    expect(screen.getByRole("button", { name: "Front" })).toHaveAttribute("aria-pressed", "true");
    await user.keyboard("]");
    expect(screen.getByRole("button", { name: "Back" })).toHaveAttribute("aria-pressed", "true");
    await user.keyboard("[[");
    expect(screen.getByRole("button", { name: "Front" })).toHaveAttribute("aria-pressed", "true");
  });

  it("nothing happens without a fine pointer, or without the draft switch", async () => {
    const user = userEvent.setup();
    media.desktop = false;
    const first = render(screenWith(published, draftOf(pant)));
    await user.click(screen.getByRole("button", { name: /^Pant, / }));
    await user.keyboard("{Control>}d{/Control}?");
    expect(hook.save).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("button", { name: /^Pant, / })).not.toHaveAttribute("aria-keyshortcuts");
    first.unmount();
    media.desktop = true;
    render(screenWith(published, null, { switches: ["view"] }));
    await user.keyboard("{Control>}d{/Control}?a");
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
