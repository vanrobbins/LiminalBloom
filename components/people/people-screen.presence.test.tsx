// Presence on the People screen (0.7.2b spec 4.3): use-room is mocked to hand back a room from the fake hub, so
// the dots and notes come from real merged awareness without a network.

import { act, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { createFakeHub } from "@/lib/realtime/fake";
import type { RealtimeRoom } from "@/lib/realtime/types";

const mocks = vi.hoisted(() => ({ room: null as RealtimeRoom | null }));
vi.mock("@/lib/realtime/use-room", () => ({ useRoom: () => ({ room: mocks.room, status: "live" }) }));
vi.mock("@/app/(app)/store/people-actions", () => ({ changeRoleAction: vi.fn(), removePersonAction: vi.fn(), cancelInvitationAction: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

import { OwnStatusProvider, useOwnStatus } from "@/components/presence/own-status";

import { PeopleScreen } from "./people-screen";
import { person, viewOf } from "./test-view";

const sa = (name: string, extra = {}) => person(name, "r-sa", "Sales Associate", 500, extra);
const me = sa("Abe Me", { isYou: true });
const zoe = sa("Zoe Sales");
const ann = sa("Ann Assistant");
const cal = sa("Cal Never");

const peer = (name: string) => ({ userId: `u-${name.replace(/\s/g, "")}`, name, initials: name.slice(0, 2) });
const names = () => screen.getAllByRole("listitem").map((li) => li.querySelector(".font-medium")?.textContent?.replace(" (you)", ""));
const rowOf = (name: string) => screen.getByText(name, { exact: false }).closest("li") as HTMLElement;

let hub: ReturnType<typeof createFakeHub>;

function show(lastSeen: Record<string, string> = {}, own: { status: "online" | "away" | "dnd"; statusText: string | null } | null = null) {
  mocks.room = hub.join(peer("Abe Me"), { canWrite: false });
  const screenEl = <PeopleScreen view={viewOf([me, zoe, ann, cal])} storeName="Spring Street" storeId="s1" lastSeen={lastSeen} />;
  return render(own ? <OwnStatusProvider initial={own}>{screenEl}</OwnStatusProvider> : screenEl);
}

beforeEach(() => {
  hub = createFakeHub();
});

describe("People presence", () => {
  it("shows a dot with its words for online, away and do not disturb, and the status text", () => {
    const zoeRoom = hub.join(peer("Zoe Sales"), { canWrite: false });
    const annRoom = hub.join(peer("Ann Assistant"), { canWrite: false });
    zoeRoom.awareness.setLocalState({ status: "online", statusText: "On the floor", page: "people", hidden: false });
    annRoom.awareness.setLocalState({ status: "dnd", statusText: null, page: "people", hidden: false });
    show();
    const zoeRow = within(rowOf("Zoe Sales"));
    expect(zoeRow.getByText("Online")).toBeInTheDocument();
    expect(zoeRow.getByText("On the floor")).toBeInTheDocument();
    expect(rowOf("Zoe Sales").querySelector("[data-presence=online]")).not.toBeNull();
    expect(within(rowOf("Ann Assistant")).getByText("Do not disturb")).toBeInTheDocument();
    expect(rowOf("Ann Assistant").querySelector("[data-presence=dnd]")).not.toBeNull();
  });

  it("shows Away, whether chosen or because every tab has been hidden for 5 minutes", () => {
    const zoeRoom = hub.join(peer("Zoe Sales"), { canWrite: false });
    const annRoom = hub.join(peer("Ann Assistant"), { canWrite: false });
    zoeRoom.awareness.setLocalState({ status: "away", statusText: null, page: "people", hidden: false });
    annRoom.awareness.setLocalState({ status: "online", statusText: null, page: "people", hidden: true, hiddenSince: Date.now() - 6 * 60_000 });
    show();
    expect(within(rowOf("Zoe Sales")).getByText("Away")).toBeInTheDocument();
    expect(within(rowOf("Ann Assistant")).getByText("Away")).toBeInTheDocument();
    expect(rowOf("Zoe Sales").querySelector("[data-presence=away]")).not.toBeNull();
  });

  it("says when someone not here was last seen, and nothing for someone never seen", () => {
    show({ [zoe.userId]: new Date(Date.now() - 3 * 3_600_000 - 60_000).toISOString() });
    expect(within(rowOf("Zoe Sales")).getByText("Last seen 3 h ago")).toBeInTheDocument();
    expect(rowOf("Zoe Sales").querySelector("[data-presence]")).toBeNull();
    expect(rowOf("Cal Never").querySelector("[data-presence-note]")).toBeNull();
    expect(within(rowOf("Cal Never")).queryByText(/Last seen/)).toBeNull();
  });

  it("shows your own row with your own status and text, though no one else is here", () => {
    show({}, { status: "away", statusText: "Back at 2" });
    const mine = within(rowOf("Abe Me"));
    expect(mine.getByText("Away")).toBeInTheDocument();
    expect(mine.getByText("Back at 2")).toBeInTheDocument();
  });

  it("publishes this tab's own presence on joining, so others can see it", () => {
    const watcher = hub.join(peer("Zoe Sales"), { canWrite: false });
    show({}, { status: "dnd", statusText: "Heads down" });
    const published = watcher.peers().find((p) => p.userId === "u-AbeMe");
    expect(published?.state).toMatchObject({ status: "dnd", statusText: "Heads down", page: "people", hidden: false });
  });

  it("republishes at once when the own status changes in this tab", () => {
    const watcher = hub.join(peer("Zoe Sales"), { canWrite: false });
    let set: (s: { status: "online" | "away" | "dnd"; statusText: string | null }, at: number) => void = () => {};
    mocks.room = hub.join(peer("Abe Me"), { canWrite: false });
    function Grab() {
      set = useOwnStatus()!.setOwn;
      return null;
    }
    render(
      <OwnStatusProvider initial={{ status: "online", statusText: null }}>
        <Grab />
        <PeopleScreen view={viewOf([me, zoe])} storeName="Spring Street" storeId="s1" />
      </OwnStatusProvider>,
    );
    act(() => set({ status: "away", statusText: "Lunch" }, 1000));
    expect(watcher.peers().find((p) => p.userId === "u-AbeMe")?.state).toMatchObject({ status: "away", statusText: "Lunch" });
  });

  it("keeps the list in the same order whether or not presence has arrived", () => {
    const zoeRoom = hub.join(peer("Zoe Sales"), { canWrite: false });
    show();
    const before = names();
    act(() => zoeRoom.awareness.setLocalState({ status: "online", statusText: "Here", page: "people", hidden: false }));
    expect(names()).toEqual(before);
    expect(within(rowOf("Zoe Sales")).getByText("Here")).toBeInTheDocument();
  });
});
