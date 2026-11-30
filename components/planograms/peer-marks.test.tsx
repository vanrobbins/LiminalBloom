// Others' selection and drag on the editor (0.7.2b spec 4.3, 5.2 rule 8): peers come from the fake hub's awareness
// through the real live-draft hook; the marks are drawn by PeerMarks. Selection and drag go out at most 20 a second.

import { act, render, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { singleBlock } from "@/lib/planograms/set-grid";
import type { PlanogramFace } from "@/lib/planograms/types";
import { createFakeHub } from "@/lib/realtime/fake";
import type { RealtimeRoom } from "@/lib/realtime/types";

const mocks = vi.hoisted(() => ({ room: null as RealtimeRoom | null }));
vi.mock("@/lib/realtime/use-room", () => ({ useRoom: () => ({ room: mocks.room, status: "live" }) }));
vi.mock("@/lib/toast", () => ({ toast: vi.fn() }));

import type { GridItem } from "./grid-items";
import { PeerMarks } from "./peer-marks";
import { FOCUS_GAP_MS, useLiveDraft } from "./use-live-draft";

const face = { faceId: "f1", label: "Front", columns: 12, rows: 4 } as unknown as PlanogramFace;
const layout = singleBlock(face);
const item = (id: string, col: number): GridItem => ({ id, faceId: "f1", productId: "p", productName: "Pant", styleNumber: null, presentation: "side_hung", pieceCount: 1, imageKey: null, categoryName: "Pants", col, row: 0, colSpan: 2, rowSpan: 1 });
const items = [item("t1", 0), item("t2", 4)];
const who = (name: string) => ({ userId: `u-${name}`, name, initials: name.slice(0, 2).toUpperCase() });
const here = { status: "online", statusText: null, page: "planogram", hidden: false };
const drag = { placementId: "t2", col: 6, row: 0, colSpan: 2, rowSpan: 1 };

let hub: ReturnType<typeof createFakeHub>;
beforeEach(() => {
  hub = createFakeHub();
});
afterEach(() => vi.useRealTimers());

function mount(props: { selection?: string | null; drag?: typeof drag | null } = {}) {
  mocks.room = hub.join(who("Abe"), { canWrite: true });
  return renderHook((p: typeof props) => {
    const live = useLiveDraft({ storeId: "s", fixtureId: "fx", showDraft: true, selfId: "u-Abe", takeIn: () => {}, ...p });
    return live;
  }, { initialProps: props });
}
const marksOf = (marks: ReturnType<typeof mount>["result"]["current"]["marks"]) => render(<PeerMarks marks={marks} items={items} layout={layout} />).container;

describe("drawing others", () => {
  it("outlines a peer's selected tile with their initials, and nothing interactive", () => {
    const a = mount();
    const b = hub.join(who("Bea"), { canWrite: true });
    act(() => b.awareness.setLocalState({ ...here, selection: "t2" }));
    const box = marksOf(a.result.current.marks);
    const sel = box.querySelector('[data-peer-selection="t2"]');
    expect(sel?.textContent).toBe("BE");
    expect(box.querySelector('[data-peer-selection="t1"]')).toBeNull();
    expect(box.firstElementChild?.getAttribute("aria-hidden")).toBe("true");
    expect(box.querySelector("button, a, [tabindex]")).toBeNull();
  });

  it("shows both tags when two people select the same tile", () => {
    const a = mount();
    const b = hub.join(who("Bea"), { canWrite: true });
    const c = hub.join(who("Cy"), { canWrite: false });
    act(() => {
      b.awareness.setLocalState({ ...here, selection: "t1" });
      c.awareness.setLocalState({ ...here, selection: "t1" });
    });
    expect(marksOf(a.result.current.marks).querySelector('[data-peer-selection="t1"]')?.textContent).toBe("BECY");
  });

  it("draws a drag as a ghost at the landing cell", () => {
    const a = mount();
    const b = hub.join(who("Bea"), { canWrite: true });
    act(() => b.awareness.setLocalState({ ...here, drag }));
    const ghost = marksOf(a.result.current.marks).querySelector<HTMLElement>('[data-peer-ghost="u-Bea"]');
    expect(ghost?.style.left).toContain("* 6)");
    expect(ghost?.textContent).toBe("BE");
  });

  it("is gone when the peer clears it or leaves", () => {
    const a = mount();
    const b = hub.join(who("Bea"), { canWrite: true });
    act(() => b.awareness.setLocalState({ ...here, selection: "t1", drag }));
    expect(a.result.current.marks).toHaveLength(1);
    act(() => b.awareness.setLocalState({ ...here }));
    expect(a.result.current.marks).toHaveLength(0);
    act(() => b.awareness.setLocalState({ ...here, selection: "t1" }));
    expect(a.result.current.marks).toHaveLength(1);
    act(() => b.leave());
    expect(a.result.current.marks).toHaveLength(0);
  });

  it("ignores a placement the draft doesn't hold", () => {
    const a = mount();
    const b = hub.join(who("Bea"), { canWrite: true });
    act(() => b.awareness.setLocalState({ ...here, selection: "nope", drag: { ...drag, placementId: "nope" } }));
    const box = marksOf(a.result.current.marks);
    expect(box.querySelector("[data-peer-selection], [data-peer-ghost]")).toBeNull();
  });

  it("never draws its own selection, from any of its tabs, as someone else's", () => {
    const a = mount({ selection: "t1" });
    const mine = hub.join(who("Abe"), { canWrite: true });
    act(() => mine.awareness.setLocalState({ ...here, selection: "t2" }));
    expect(a.result.current.marks).toEqual([]);
  });
});

describe("publishing", () => {
  const sent = () => {
    const seen: unknown[] = [];
    const peer = hub.join(who("Bea"), { canWrite: false });
    peer.awareness.on("change", () => seen.push(peer.peers().find((p) => p.userId === "u-Abe")?.state));
    return seen as Array<{ selection?: string; drag?: typeof drag } | undefined>;
  };

  it("sends this device's selection and drag, and clears them", () => {
    vi.useFakeTimers();
    const a = mount();
    const seen = sent();
    act(() => a.rerender({ selection: "t1", drag }));
    act(() => void vi.advanceTimersByTime(FOCUS_GAP_MS));
    expect(seen.at(-1)).toMatchObject({ selection: "t1", drag });
    act(() => a.rerender({ selection: null, drag: null }));
    act(() => void vi.advanceTimersByTime(FOCUS_GAP_MS));
    expect(seen.at(-1)).toMatchObject({ selection: undefined, drag: undefined });
  });

  it("sends at most one per gap, and the last position follows", () => {
    vi.useFakeTimers();
    const a = mount();
    const seen = sent();
    act(() => void vi.advanceTimersByTime(FOCUS_GAP_MS));
    act(() => a.rerender({ selection: "t1", drag }));
    const first = seen.length;
    for (let i = 1; i <= 20; i++) act(() => a.rerender({ selection: "t1", drag: { ...drag, col: 6 + i } }));
    expect(seen.length - first).toBeLessThanOrEqual(1);
    act(() => void vi.advanceTimersByTime(FOCUS_GAP_MS * 2));
    expect(seen.at(-1)?.drag?.col).toBe(26);
    expect(seen.length - first).toBeLessThanOrEqual(2);
  });
});
