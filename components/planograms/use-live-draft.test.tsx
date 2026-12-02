// Live drafts (0.7.2b spec 5): use-room is mocked to hand back a room from the fake hub, so a write by one peer
// reaches another through real Yjs updates. The draft hook is the real one; the server actions are mocked.

import { act, render, renderHook, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";

import { readDraft, writeDraft, writeGone } from "@/lib/planograms/live-doc";
import type { DraftState, PlacementView } from "@/lib/planograms/types";
import { createFakeHub } from "@/lib/realtime/fake";
import type { RealtimeRoom, RealtimeStatus } from "@/lib/realtime/types";

const actions = vi.hoisted(() => ({ saveChangeAction: vi.fn(), reloadDraftAction: vi.fn() }));
vi.mock("@/app/(app)/planograms/actions", () => actions);
vi.mock("@/lib/toast", () => ({ toast: vi.fn() }));
const mocks = vi.hoisted(() => ({ room: null as RealtimeRoom | null, status: "live" as RealtimeStatus }));
vi.mock("@/lib/realtime/use-room", () => ({ useRoom: () => ({ room: mocks.room, status: mocks.status }) }));

import { AlsoHere } from "./also-here";
import { useLiveDraft } from "./use-live-draft";
import { usePlanogramDraft } from "./use-planogram-draft";

const ID = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const placed = (n: number, version = 1): PlacementView => ({ id: ID(n), productId: ID(9), faceId: ID(8), presentation: "side_hung", col: n, row: 0, colSpan: 2, rowSpan: 1, pieceCount: 1, version, depth: 0, productName: "Pant", styleNumber: null, imageKey: null, categoryName: "Pants" });
const draft = (v: number, ...tiles: PlacementView[]): DraftState => ({ planogramVersion: v, placements: tiles });
const remove = { kind: "remove" as const, id: ID(1), version: 1 };
const who = (name: string) => ({ userId: `u-${name}`, name, initials: name.slice(0, 2) });
const here = { status: "online", statusText: null, page: "planogram", hidden: false };

let hub: ReturnType<typeof createFakeHub>;
let onGone: Mock<() => void>;

function mountA(canWrite = true, showDraft = true, initial: DraftState | null = draft(3, placed(1)), loadedVersion: number | null = null) {
  mocks.room = hub.join(who("Abe"), { canWrite });
  return renderHook(() => {
    const d = usePlanogramDraft("fx", initial, onGone, loadedVersion);
    const live = useLiveDraft({ storeId: "store-1", fixtureId: "fx", showDraft, takeIn: d.takeIn, onSavedRef: d.onSavedRef });
    return { d, live };
  });
}
const peerRoom = (name = "Bea", canWrite = true) => hub.join(who(name), { canWrite });

beforeEach(() => {
  vi.resetAllMocks();
  hub = createFakeHub();
  mocks.status = "live";
  onGone = vi.fn();
});

describe("live draft", () => {
  it("takes in a draft a peer wrote", () => {
    const a = mountA();
    const b = peerRoom();
    act(() => void b.transact((doc) => writeDraft(doc, draft(5, placed(1, 2), placed(2)))));
    expect(a.result.current.d.draft).toEqual(draft(5, placed(1, 2), placed(2)));
  });

  it("drops an older planogramVersion from the doc", () => {
    const a = mountA();
    const b = peerRoom();
    act(() => void b.transact((doc) => writeDraft(doc, draft(2))));
    expect(a.result.current.d.draft).toEqual(draft(3, placed(1)));
  });

  it("takes in the draft already in the doc when joining late", () => {
    const b = peerRoom();
    b.transact((doc) => writeDraft(doc, draft(7, placed(3))));
    const a = mountA();
    expect(a.result.current.d.draft).toEqual(draft(7, placed(3)));
  });

  it("applies a doc draft that arrives while a save is waiting only after the save returns", async () => {
    let finish!: (v: unknown) => void;
    actions.saveChangeAction.mockReturnValue(new Promise((r) => (finish = r)));
    const a = mountA();
    const b = peerRoom();
    let saving!: Promise<unknown>;
    act(() => void (saving = a.result.current.d.save(remove)));
    act(() => void b.transact((doc) => writeDraft(doc, draft(9, placed(2)))));
    expect(a.result.current.d.draft).toEqual(draft(3, placed(1)));
    await act(async () => {
      finish({ status: "saved", draft: draft(4) });
      await saving;
    });
    expect(a.result.current.d.draft).toEqual(draft(9, placed(2)));
  });

  it("leaves when the doc says gone", () => {
    mountA();
    const b = peerRoom();
    act(() => void b.transact((doc) => writeGone(doc, 3)));
    expect(onGone).toHaveBeenCalledTimes(1);
  });

  it("ignores a gone left by an older draft when a newer one is held", () => {
    const b = peerRoom();
    b.transact((doc) => writeGone(doc, 2));
    mountA();
    expect(onGone).not.toHaveBeenCalled();
    act(() => void b.transact((doc) => writeGone(doc, 2)));
    expect(onGone).not.toHaveBeenCalled();
  });

  it("ignores a gone when no draft is held", () => {
    mountA(true, true, null);
    const b = peerRoom();
    act(() => void b.transact((doc) => writeGone(doc, 9)));
    expect(onGone).not.toHaveBeenCalled();
  });

  it("a page holding no draft takes in only a doc draft above the version it loaded with", () => {
    const a = mountA(true, true, null, 6);
    const b = peerRoom();
    act(() => void b.transact((doc) => writeDraft(doc, draft(6, placed(1)))));
    expect(a.result.current.d.draft).toBeNull();
    act(() => void b.transact((doc) => writeDraft(doc, draft(7, placed(1)))));
    expect(a.result.current.d.draft).toEqual(draft(7, placed(1)));
  });

  it("sends the latest write refused while connecting once the room is live, and only the latest", async () => {
    actions.saveChangeAction.mockResolvedValueOnce({ status: "saved", draft: draft(4) }).mockResolvedValueOnce({ status: "saved", draft: draft(5, placed(2)) });
    mocks.status = "connecting";
    const a = mountA();
    const room = mocks.room!;
    const real = room.transact.bind(room);
    let connected = false;
    room.transact = (fn) => (connected ? real(fn) : false);
    const b = peerRoom();
    await act(() => a.result.current.d.save(remove));
    await act(() => a.result.current.d.save(remove));
    expect(readDraft(b.doc)).toBeNull();
    connected = true;
    mocks.status = "live";
    a.rerender();
    expect(readDraft(b.doc)).toEqual({ kind: "draft", draft: draft(5, placed(2)) });
  });

  it("retries a queued write when the room is live but cannot write yet, and sends it once it can", async () => {
    vi.useFakeTimers();
    try {
      actions.saveChangeAction.mockResolvedValueOnce({ status: "saved", draft: draft(4) });
      mocks.status = "connecting";
      const a = mountA();
      const room = mocks.room!;
      const real = room.transact.bind(room);
      let allowed = false;
      room.transact = (fn) => (allowed ? real(fn) : false);
      const b = peerRoom();
      await act(() => a.result.current.d.save(remove));
      mocks.status = "live";
      a.rerender();
      expect(readDraft(b.doc)).toBeNull();
      allowed = true;
      await act(() => vi.advanceTimersByTimeAsync(500));
      expect(readDraft(b.doc)).toEqual({ kind: "draft", draft: draft(4) });
    } finally {
      vi.useRealTimers();
    }
  });

  it("gives up on a queued write after 3 refused tries", async () => {
    vi.useFakeTimers();
    try {
      actions.saveChangeAction.mockResolvedValueOnce({ status: "saved", draft: draft(4) });
      mocks.status = "connecting";
      const a = mountA();
      const room = mocks.room!;
      const tried = vi.fn(() => false);
      room.transact = tried;
      await act(() => a.result.current.d.save(remove));
      mocks.status = "live";
      a.rerender();
      await act(() => vi.advanceTimersByTimeAsync(5000));
      expect(tried).toHaveBeenCalledTimes(4); // the save itself, then 3 tries once live
    } finally {
      vi.useRealTimers();
    }
  });

  it("ignores junk in the doc", () => {
    const a = mountA();
    const b = peerRoom();
    act(() => void b.transact((doc) => doc.getMap("drafts").set("v9", { kind: "draft", draft: { planogramVersion: 9, placements: "x" } })));
    expect(a.result.current.d.draft).toEqual(draft(3, placed(1)));
    expect(onGone).not.toHaveBeenCalled();
  });

  it("writes a saved reply into the doc for the others, and does not read it back as theirs", async () => {
    actions.saveChangeAction.mockResolvedValue({ status: "saved", draft: draft(4) });
    const a = mountA();
    const b = peerRoom();
    const onTake = vi.fn();
    a.result.current.d.onTakeRef.current = onTake;
    await act(() => a.result.current.d.save(remove));
    expect(readDraft(b.doc)).toEqual({ kind: "draft", draft: draft(4) });
    expect(onTake).toHaveBeenCalledTimes(1);
  });

  it("does not write a refused save into the doc", async () => {
    actions.saveChangeAction.mockResolvedValue({ status: "refused", message: "Changed on another device", draft: draft(6, placed(1, 2)) });
    const a = mountA();
    const b = peerRoom();
    await act(() => a.result.current.d.save(remove));
    expect(readDraft(b.doc)).toBeNull();
  });

  it("a read-only connection sees drafts but never writes", async () => {
    actions.saveChangeAction.mockResolvedValue({ status: "saved", draft: draft(4) });
    const a = mountA(false);
    const b = peerRoom("Bea", true);
    act(() => void b.transact((doc) => writeDraft(doc, draft(5, placed(2)))));
    expect(a.result.current.d.draft).toEqual(draft(5, placed(2)));
    const transact = vi.spyOn(mocks.room as RealtimeRoom, "transact");
    await act(() => a.result.current.d.save(remove));
    // It tried; the room refused, so the doc still holds the peer's draft.
    expect(transact.mock.results.every((r) => r.value === false)).toBe(true);
    expect(readDraft(b.doc)).toEqual({ kind: "draft", draft: draft(5, placed(2)) });
  });

  it("writeGone marks the doc for the others", () => {
    const a = mountA();
    const b = peerRoom();
    act(() => a.result.current.live.writeGone(3));
    expect(readDraft(b.doc)).toEqual({ kind: "gone", version: 3 });
  });

  it("a screen without draft rights does not take drafts in", () => {
    const a = mountA(false, false, null);
    const b = peerRoom();
    act(() => void b.transact((doc) => writeDraft(doc, draft(5))));
    expect(a.result.current.d.draft).toBeNull();
  });
});

describe("Also here", () => {
  it("lists the others with their status in each label", () => {
    peerRoom("Bea").awareness.setLocalState({ ...here, status: "away" });
    const a = mountA();
    render(<AlsoHere people={a.result.current.live.people} status="live" />);
    expect(screen.getByRole("img", { name: "Bea, Away" })).toBeInTheDocument();
    expect(a.result.current.live.people.map((p) => p.name)).toEqual(["Bea"]);
  });

  it("puts the status note in the accessible name, not only the tooltip", () => {
    peerRoom("Bea").awareness.setLocalState({ ...here, status: "dnd", statusText: "in a meeting" });
    const a = mountA();
    render(<AlsoHere people={a.result.current.live.people} status="live" />);
    expect(screen.getByRole("img", { name: "Bea, Do not disturb: in a meeting" })).toBeInTheDocument();
  });

  it("leaves out the signed-in person's own other tabs", () => {
    peerRoom("Abe").awareness.setLocalState(here);
    peerRoom("Bea").awareness.setLocalState(here);
    mocks.room = hub.join(who("Abe"), { canWrite: true });
    const a = renderHook(() => useLiveDraft({ storeId: "store-1", fixtureId: "fx", showDraft: false, selfId: "u-Abe", takeIn: vi.fn() }));
    render(<AlsoHere people={a.result.current.people} status="live" />);
    expect(screen.queryByRole("img", { name: /^Abe/ })).toBeNull();
    expect(screen.getByRole("img", { name: "Bea, Online" })).toBeInTheDocument();
  });

  it("shows three and +N for the rest", () => {
    ["Bea", "Cy", "Di", "Ed", "Flo"].forEach((n) => peerRoom(n).awareness.setLocalState(here));
    const a = mountA();
    render(<AlsoHere people={a.result.current.live.people} status="live" />);
    expect(screen.getAllByRole("img")).toHaveLength(3);
    expect(screen.getByText("+2")).toBeInTheDocument();
  });

  it("says Live updates paused, in a polite live region", () => {
    const view = render(<AlsoHere people={[]} status="paused" />);
    expect(view.container.querySelector("[aria-live=polite]")).toContainElement(screen.getByText("Live updates paused"));
  });

  it("keeps the live region on the page, empty, when no one is here", () => {
    const view = render(<AlsoHere people={[]} status="live" />);
    expect(view.container.querySelector("[aria-live=polite]")?.textContent).toBe("");
  });
});

describe("review signal and access (0.7.5 spec 4.2)", () => {
  const sent = { id: "r1", state: "waiting" as const, at: 5 };

  it("carries a review signal to a read-only peer through awareness, not the doc", () => {
    const seen = vi.fn();
    mocks.room = hub.join(who("Abe"), { canWrite: false });
    renderHook(() => useLiveDraft({ storeId: "store-1", fixtureId: "fx", showDraft: true, selfId: "u-Abe", takeIn: vi.fn(), onReview: seen }));
    const sender = peerRoom("Bea", false);
    act(() => sender.awareness.setLocalState({ ...here, review: sent }));
    expect(seen).toHaveBeenCalledWith(sent);
    expect([...sender.doc.getMap("meta").keys()]).toEqual([]);
  });

  it("announces its own signal even on a read-only connection", () => {
    const a = mountA(false);
    const peer = peerRoom();
    act(() => a.result.current.live.signalReview(sent));
    expect(peer.peers()[0].state).toMatchObject({ review: sent });
  });

  it("reconnects for a fresh token when the lock changes, not otherwise", () => {
    let allowed = false;
    mocks.room = hub.join(who("Abe"), { canWrite: false, onReconnect: () => allowed });
    const reconnect = vi.spyOn(mocks.room, "reconnect");
    const view = renderHook((locked: boolean) => useLiveDraft({ storeId: "store-1", fixtureId: "fx", showDraft: true, takeIn: vi.fn(), locked }), { initialProps: true });
    expect(reconnect).not.toHaveBeenCalled();
    allowed = true;
    view.rerender(false);
    expect(reconnect).toHaveBeenCalledTimes(1);
    expect(mocks.room.canWrite()).toBe(true);
    view.rerender(false);
    expect(reconnect).toHaveBeenCalledTimes(1);
  });
});
