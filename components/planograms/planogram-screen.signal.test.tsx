// The live review signal on the planogram screen (0.7.5 spec 4.2): a peer's awareness event is judged against the newest round the server
// rendered. An event for a round the page already shows (or an older one) does nothing; a newer round reloads once. use-room hands back a
// room from the fake hub, so the signal travels through the real awareness path.

import { act, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ refresh: vi.fn(), room: null as import("@/lib/realtime/types").RealtimeRoom | null }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: mocks.refresh, push: vi.fn() }) }));
vi.mock("next/link", () => ({ default: ({ href, children, ...props }: React.ComponentProps<"a">) => <a href={href} {...props}>{children}</a> }));
vi.mock("@/components/store-map/use-media-query", () => ({ PHONE_QUERY: "", useMediaQuery: () => false }));
vi.mock("@/lib/realtime/use-room", () => ({ useRoom: () => ({ room: mocks.room, status: "live" }) }));
vi.mock("@/lib/toast", () => ({ toast: vi.fn() }));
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

import { createFakeHub } from "@/lib/realtime/fake";
import type { PlanogramFace, PlanogramScope } from "@/lib/planograms/types";

import { PlanogramScreen } from "./planogram-screen";

const front: PlanogramFace = { faceId: "00000000-0000-4000-8000-000000000001", fixtureId: "r", fixtureName: "Rack 1", fixtureType: "rack", side: "front", setSide: null, label: "Front", columns: 4, rows: 3 };
const scope: PlanogramScope = { fixtureId: "r", fixtureName: "Rack 1", isSet: false, faces: [front] };
const here = { status: "online", statusText: null, page: "planogram", hidden: false };
const who = (name: string) => ({ userId: `u-${name}`, name, initials: name.slice(0, 2) });
const PAGE = { id: "r2", state: "waiting", at: 2000 };

let hub: ReturnType<typeof createFakeHub>;
beforeEach(() => {
  vi.useFakeTimers();
  mocks.refresh.mockReset();
  hub = createFakeHub();
  mocks.room = hub.join(who("Abe"), { canWrite: false });
  render(<PlanogramScreen member={{ switches: ["view", "planograms.draft"] }} scope={scope} row={null} latest={null} draft={null} viewing={null} looks={{}} highlightProductId={null} dueDate={null} today="2026-12-01" storeId="s" userId="u-Abe" latestRound={PAGE} />);
});
afterEach(() => vi.useRealTimers());

const announce = (review: unknown, name = "Bea") => {
  const peer = hub.join(who(name), { canWrite: false });
  act(() => peer.awareness.setLocalState({ ...here, review }));
  act(() => void vi.advanceTimersByTime(10));
};

describe("PlanogramScreen live review signal", () => {
  it("ignores an event for the round the page already shows, and an older one", () => {
    announce({ id: "r2", state: "waiting", at: 2000 });
    announce({ id: "r1", state: "changes_requested", at: 1000 }, "Cy");
    expect(mocks.refresh).not.toHaveBeenCalled();
  });

  it("reloads once when the same round moved on, however often it is repeated", () => {
    announce({ id: "r2", state: "changes_requested", at: 2000 });
    announce({ id: "r2", state: "changes_requested", at: 2000 }, "Cy");
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
  });

  it("reloads for a newer round, and again for a later one only after the gap", () => {
    announce({ id: "r3", state: "waiting", at: 3000 });
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
    announce({ id: "r4", state: "waiting", at: 4000 }, "Cy");
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
    act(() => void vi.advanceTimersByTime(5000));
    expect(mocks.refresh).toHaveBeenCalledTimes(2);
  });
});
