// Auto-Build on the planogram screen (0.8.8 spec §4.4-4.5, §8): the entry, the proposal laid over the draft, Leave out, a peer's draft,
// Discard's confirm, and Accept (the draft adopted, history cleared, a toast with Undo).

import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const actions = vi.hoisted(() => ({ autoBuildAction: vi.fn(), acceptAutoBuildAction: vi.fn(), undoAutoBuildAction: vi.fn() }));
vi.mock("@/app/(app)/planograms/auto-build-actions", () => actions);
vi.mock("@/app/(app)/planograms/actions", () => ({
  pickerSearch: async () => [],
  beginDraftAction: async () => null,
  reloadDraftAction: async () => null,
  saveChangeAction: async () => null,
  startDraftAction: async () => null,
  discardDraftAction: async () => null,
  setDueDateAction: async () => null,
  previewPublishAction: async () => null,
  publishAction: async () => null,
}));
vi.mock("@/app/(app)/planograms/review-actions", () => ({ previewDraftAction: async () => null, sendForReviewAction: async () => null, withdrawReviewAction: async () => null, requestChangesAction: async () => null, reviewHistoryAction: async () => [] }));
const router = vi.hoisted(() => ({ refresh: vi.fn(), push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("next/link", () => ({ default: ({ href, children, ...props }: React.ComponentProps<"a">) => <a href={href} {...props}>{children}</a> }));
vi.mock("@/components/store-map/use-media-query", () => ({ PHONE_QUERY: "", useMediaQuery: () => false }));
const toasts = vi.hoisted(() => ({ toast: vi.fn(), dismissToast: vi.fn() }));
vi.mock("@/lib/toast", () => toasts);

import type { Switch } from "@/lib/access/switches";
import type { AiStatus } from "@/lib/ai/status";
import type { Proposal } from "@/lib/planograms/auto-build/types";
import type { PublishedVersion } from "@/lib/planograms/queries";
import type { Round } from "@/lib/planograms/review";
import type { DraftState, PlacementView, PlanogramFace, PlanogramScope } from "@/lib/planograms/types";

import { PlanogramScreen } from "./planogram-screen";

const front: PlanogramFace = { faceId: "00000000-0000-4000-8000-000000000001", fixtureId: "r", fixtureName: "Rack 1", fixtureType: "rack", side: "front", setSide: null, label: "Front", columns: 8, rows: 3 };
const scope: PlanogramScope = { fixtureId: "r", fixtureName: "Rack 1", isSet: false, faces: [front] };
const cells = { col: 0, row: 0, colSpan: 2, rowSpan: 1, presentation: "folded" as const, pieceCount: 4 };
const pant: PlacementView = { ...cells, id: "d1", faceId: front.faceId, productId: "pant", productName: "Pant", styleNumber: "P-1", version: 1, depth: 0, imageKey: null, categoryName: "Denim" };
const published: PublishedVersion = { number: 1, publishedAt: new Date("2026-10-08T12:00:00Z"), publishedByName: "Van", summary: null, placements: [] };
const draft: DraftState = { planogramVersion: 3, placements: [pant] };
const ready: AiStatus = { state: "ready", canConnect: true, usedToday: 1, dailyCap: null, model: "claude-sonnet-5-5" };
const proposed = { productId: "pant", faceId: front.faceId, presentation: "folded" as const, colSpan: 2, rowSpan: 1, pieceCount: 2 };
const proposal: Proposal = {
  requestId: "r1",
  mode: "fill",
  faceIds: [front.faceId],
  baseVersion: 3,
  replaces: [],
  placements: [{ ...proposed, key: "k1", col: 2, row: 0 }, { ...proposed, key: "k2", col: 4, row: 0 }],
  leftOut: [{ productId: "tee", name: "Tee", faceLabel: "Front", reason: "Off the edge of the face" }],
  unmatched: 1,
  note: "Laid out left to right.",
};

function show(over: { switches?: Switch[]; ai?: AiStatus | null; review?: Round | null; draft?: DraftState | null } = {}) {
  const props = { scope, row: null, latest: published, draft: over.draft === undefined ? draft : over.draft, viewing: null, looks: {}, highlightProductId: null, dueDate: null, today: "2026-12-01", review: over.review ?? null, now: "2026-12-01T12:00:00Z", aiStatus: over.ai === undefined ? ready : over.ai };
  return render(<PlanogramScreen member={{ switches: over.switches ?? ["planograms.draft"] }} {...props} />);
}
async function propose(made: Proposal = proposal) {
  actions.autoBuildAction.mockResolvedValue({ status: "proposal", proposal: made, usedToday: 2 });
  await userEvent.click(screen.getByRole("button", { name: "Auto-Build" }));
  await userEvent.click(screen.getByRole("button", { name: "Add what's on these faces" }));
  await userEvent.click(screen.getByRole("button", { name: "Build" }));
  return await screen.findByText("2 placed");
}

describe("Auto-Build on the planogram screen", () => {
  beforeEach(() => {
    Object.values(actions).forEach((a) => a.mockReset());
    toasts.toast.mockReset();
    router.refresh.mockReset();
  });

  it("shows the entry beside Add when AI is on and the person may draft", () => {
    show();
    expect(screen.getByRole("button", { name: "Auto-Build" })).toBeInTheDocument();
  });

  it("hides the entry when AI is off, without the draft switch, or while the draft waits for review", () => {
    const { unmount } = show({ ai: { ...ready, state: "off" } });
    expect(screen.queryByRole("button", { name: "Auto-Build" })).toBeNull();
    unmount();
    const other = show({ switches: ["planograms.publish"] });
    expect(screen.queryByRole("button", { name: "Auto-Build" })).toBeNull();
    other.unmount();
    show({ review: { id: "r1", state: "waiting", sentByName: "Jo", sentNote: null, createdAt: new Date(), draftVersion: 3 } as Round });
    expect(screen.queryByRole("button", { name: "Auto-Build" })).toBeNull();
  });

  it("not connected still opens the sheet, with the pointer", async () => {
    show({ ai: { ...ready, state: "not_connected" } });
    await userEvent.click(screen.getByRole("button", { name: "Auto-Build" }));
    expect(screen.getByText("Connect AI on the Store page.")).toBeInTheDocument();
  });

  it("lays the proposal over the draft: counts, new tiles, the base kept, and the corner bar replaced", async () => {
    show();
    await propose();
    const bar = document.querySelector("[data-proposal-bar]") as HTMLElement;
    expect(within(bar).getByText("Auto-Build")).toBeInTheDocument();
    expect(within(bar).getByRole("button", { name: "1 left out" })).toBeInTheDocument();
    expect(within(bar).getByText("Laid out left to right.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add product" })).toBeNull();
    expect(document.querySelectorAll("[data-proposed]")).toHaveLength(2);
    expect(document.querySelectorAll("[data-dimmed]")).toHaveLength(1);
  });

  it("the left out list names who and why, and counts what did not match", async () => {
    show();
    await propose();
    await userEvent.click(screen.getByRole("button", { name: "1 left out" }));
    const list = screen.getByRole("dialog", { name: "Left out" });
    expect(within(list).getByText("Tee · Front")).toBeInTheDocument();
    expect(within(list).getByText("Off the edge of the face")).toBeInTheDocument();
    expect(within(list).getByText("and 1 suggestion that didn't match")).toBeInTheDocument();
  });

  it("Leave out drops the selected tile and lists it", async () => {
    show();
    await propose();
    expect(screen.queryByRole("button", { name: /^Leave out/ })).toBeNull();
    await userEvent.click(document.querySelector('[data-placement="k1"]') as HTMLElement);
    await userEvent.click(screen.getByRole("button", { name: /^Leave out/ }));
    expect(document.querySelectorAll("[data-proposed]")).toHaveLength(1);
    expect(screen.getByText("1 placed")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "2 left out" })).toBeInTheDocument();
  });

  it("Discard asks first with Cancel focused, and writes nothing", async () => {
    show();
    await propose();
    await userEvent.click(screen.getByRole("button", { name: "Discard" }));
    const confirm = screen.getByRole("dialog", { name: "Discard this Auto-Build?" });
    expect(within(confirm).getByRole("button", { name: "Cancel" })).toHaveFocus();
    await userEvent.click(within(confirm).getByRole("button", { name: "Discard" }));
    expect(document.querySelector("[data-proposal-bar]")).toBeNull();
    expect(document.querySelectorAll("[data-proposed]")).toHaveLength(0);
    expect(actions.acceptAutoBuildAction).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Add product" })).toBeInTheDocument();
  });

  it("Accept sends the rows still clear, takes the draft the server returns and offers Undo in a toast", async () => {
    const saved: DraftState = { planogramVersion: 4, placements: [pant, { ...pant, id: "n1", col: 2 }, { ...pant, id: "n2", col: 4 }] };
    const undo = { version: 4, added: ["n1", "n2"], removed: [] };
    actions.acceptAutoBuildAction.mockResolvedValue({ status: "saved", draft: saved, started: false, placed: 2, leftOut: [], undo });
    actions.undoAutoBuildAction.mockResolvedValue({ status: "saved", draft: draft });
    show();
    await propose();
    await userEvent.click(screen.getByRole("button", { name: "Accept" }));
    expect(actions.acceptAutoBuildAction).toHaveBeenCalledWith("r", expect.objectContaining({ mode: "fill", baseVersion: 3, replaces: [], placements: [expect.objectContaining({ col: 2 }), expect.objectContaining({ col: 4 })] }));
    expect(document.querySelector("[data-proposal-bar]")).toBeNull();
    expect(document.querySelectorAll('[data-placement]')).toHaveLength(3);
    const call = toasts.toast.mock.calls[0][0];
    expect(call.title).toBe("Auto-Build placed 2 products");
    await act(async () => call.action.onSelect());
    expect(actions.undoAutoBuildAction).toHaveBeenCalledWith("r", undo);
    expect(toasts.toast).toHaveBeenLastCalledWith({ tone: "success", title: "Auto-Build undone" });
  });

  it("a refused Accept says why on the bar and keeps the proposal", async () => {
    actions.acceptAutoBuildAction.mockResolvedValue({ status: "refused", message: "Nothing fit. Try fewer products or another way to build.", draft });
    show();
    await propose();
    await userEvent.click(screen.getByRole("button", { name: "Accept" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Nothing fit.");
    expect(document.querySelector("[data-proposal-bar]")).not.toBeNull();
  });

  it("Rearrange over rows that changed since says so and turns Accept off; Discard stays", async () => {
    show();
    await propose({ ...proposal, mode: "rearrange", replaces: [{ id: "d1", version: 9 }] });
    expect(screen.getByRole("alert")).toHaveTextContent("These faces changed while you looked.");
    expect(screen.getByRole("button", { name: "Accept" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Discard" })).toBeEnabled();
  });

  it("Rearrange hides the picked faces' base tiles", async () => {
    show();
    await propose({ ...proposal, mode: "rearrange", replaces: [{ id: "d1", version: 1 }] });
    expect(document.querySelectorAll("[data-dimmed]")).toHaveLength(0);
    expect(document.querySelectorAll("[data-placement]:not([data-proposed])")).toHaveLength(0);
  });
});
