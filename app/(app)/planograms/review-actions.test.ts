// Who may send, send back and withdraw (0.7.5 spec §4, §6): each action is refused without its switch and writes
// nothing; a publisher never sends; a drafter withdraws only their own round. The writes are stood in for.

import { randomUUID } from "node:crypto";

import { beforeEach, describe, expect, it, vi } from "vitest";

const fake = vi.hoisted(() => ({
  sendForReview: vi.fn(async () => ({ status: "sent", id: "r1", version: 3, at: new Date("2026-12-01T10:00:00Z") }) as unknown),
  requestChanges: vi.fn(async () => ({ status: "saved" }) as unknown),
  withdrawReview: vi.fn(async () => ({ status: "saved" }) as unknown),
  reviewById: vi.fn(async () => ({ id: "r1", sentBy: "member-123" }) as unknown),
  reviewHistory: vi.fn(async () => [{ id: "r1" }] as unknown),
  loadPlanogram: vi.fn(async () => ({ row: { id: "plan" }, draft: null as unknown })),
  scopeFor: vi.fn(async () => null as unknown),
  draftIssues: vi.fn(() => new Map<string, string>()),
  storeHasPublisher: vi.fn(async () => true),
}));
vi.mock("@/lib/current-member");
vi.mock("@/lib/planograms/review", async (original) => ({
  ...(await original<object>()),
  sendForReview: fake.sendForReview,
  requestChanges: fake.requestChanges,
  withdrawReview: fake.withdrawReview,
  reviewById: fake.reviewById,
  reviewHistory: fake.reviewHistory,
}));
vi.mock("@/lib/planograms/queries", () => ({ loadPlanogram: fake.loadPlanogram }));
vi.mock("@/lib/planograms/write-core", () => ({ scopeFor: fake.scopeFor }));
vi.mock("@/lib/planograms/rules", () => ({ draftIssues: fake.draftIssues }));
vi.mock("@/lib/planograms/review-publishers", () => ({ storeHasPublisher: fake.storeHasPublisher }));

import type { Switch } from "@/lib/access/switches";
import { guardFor, memberWith } from "@/lib/access/test-guard";
import * as currentMember from "@/lib/current-member";

import { requestChangesAction, reviewHistoryAction, sendForReviewAction, withdrawReviewAction } from "./review-actions";

let who = memberWith("store_a", []);
const as = (...switches: Switch[]) => {
  who = memberWith("store_a", switches);
};
beforeEach(() => {
  vi.clearAllMocks();
  fake.storeHasPublisher.mockResolvedValue(true);
  fake.reviewById.mockResolvedValue({ id: "r1", sentBy: "member-123" });
  as();
  vi.mocked(currentMember.requireSwitchForAction).mockImplementation(guardFor(() => who));
});

const f = randomUUID();
const adj = randomUUID();
const review = randomUUID();
const writes = [fake.sendForReview, fake.requestChanges, fake.withdrawReview];
const nothingWritten = () => {
  for (const write of writes) expect(write).not.toHaveBeenCalled();
};

describe("sendForReviewAction", () => {
  it("is refused without planograms.draft", async () => {
    as("view");
    expect(await sendForReviewAction(f, null, 2, "")).toMatchObject({ status: "forbidden" });
    nothingWritten();
  });

  it("is refused for a publisher, who publishes instead", async () => {
    as("view", "planograms.draft", "planograms.publish");
    expect(await sendForReviewAction(f, null, 2, "")).toEqual({ status: "refused", message: "You can publish this yourself." });
    nothingWritten();
  });

  it("sends in the member's store as the member, and says when no one can publish", async () => {
    as("view", "planograms.draft");
    expect(await sendForReviewAction(f, adj, 2, "Moved denim")).toEqual({ status: "sent", id: "r1", version: 3, at: "2026-12-01T10:00:00.000Z", noPublisher: false });
    expect(fake.sendForReview).toHaveBeenCalledWith("store_a", f, adj, 2, { id: "member-123", name: "Test User" }, "Moved denim");
    fake.storeHasPublisher.mockResolvedValue(false);
    expect(await sendForReviewAction(f, null, 2, "")).toEqual({ status: "sent", id: "r1", version: 3, at: "2026-12-01T10:00:00.000Z", noPublisher: true, message: "No one here can publish yet. A manager can give a role 'Publish planograms'." });
  });

  it("refuses a planogram draft with marked placements, as a publish would, and writes nothing", async () => {
    as("view", "planograms.draft");
    fake.scopeFor.mockResolvedValueOnce({ faces: [] });
    fake.loadPlanogram.mockResolvedValueOnce({ row: { id: "plan" }, draft: { placements: [] } });
    fake.draftIssues.mockReturnValueOnce(new Map([["p1", "Overlaps"]]));
    expect(await sendForReviewAction(f, null, 2, "")).toEqual({ status: "refused", message: "Fix the marked placements before sending." });
    nothingWritten();
  });

  it("refuses bad input and a note over 300 without writing", async () => {
    as("view", "planograms.draft");
    for (const bad of [() => sendForReviewAction("nope", null, 2, ""), () => sendForReviewAction(f, "nope", 2, ""), () => sendForReviewAction(f, null, 0, ""), () => sendForReviewAction(f, null, 2, "x".repeat(301))]) {
      expect(await bad()).toMatchObject({ status: "refused" });
    }
    nothingWritten();
  });

  it("says the draft changed, or hands back the open round", async () => {
    as("view", "planograms.draft");
    fake.sendForReview.mockResolvedValueOnce({ status: "draft-changed" });
    expect(await sendForReviewAction(f, null, 2, "")).toEqual({ status: "refused", message: "The draft changed. Check it, then send again." });
    fake.sendForReview.mockResolvedValueOnce({ status: "already-waiting", round: { id: "r1" } });
    expect(await sendForReviewAction(f, null, 2, "")).toMatchObject({ status: "already-waiting", round: { id: "r1" } });
  });
});

describe("requestChangesAction", () => {
  it("is refused without planograms.publish, even for a drafter", async () => {
    as("view", "planograms.draft");
    expect(await requestChangesAction(review, 1, "Swap it")).toMatchObject({ status: "forbidden" });
    nothingWritten();
  });

  it("needs a note of 1 to 300 characters", async () => {
    as("view", "planograms.publish");
    expect(await requestChangesAction(review, 1, "   ")).toMatchObject({ status: "refused" });
    expect(await requestChangesAction(review, 1, "x".repeat(301))).toMatchObject({ status: "refused" });
    nothingWritten();
    expect(await requestChangesAction(review, 1, "  Swap the knit  ")).toEqual({ status: "saved" });
    expect(fake.requestChanges).toHaveBeenCalledWith("store_a", review, 1, { id: "member-123", name: "Test User" }, "  Swap the knit  ");
  });

  it("says who got there first", async () => {
    as("view", "planograms.publish");
    fake.requestChanges.mockResolvedValueOnce({ status: "already-decided", state: "published", by: "Sam" });
    expect(await requestChangesAction(review, 1, "Swap")).toEqual({ status: "refused", message: "Already published by Sam" });
    fake.requestChanges.mockResolvedValueOnce({ status: "already-decided", state: "changes_requested", by: "Sam" });
    expect(await requestChangesAction(review, 1, "Swap")).toEqual({ status: "refused", message: "Already sent back by Sam" });
  });
});

describe("withdrawReviewAction", () => {
  it("lets the sender withdraw their own round", async () => {
    as("view", "planograms.draft");
    expect(await withdrawReviewAction(review, 1)).toEqual({ status: "saved" });
    expect(fake.reviewById).toHaveBeenCalledWith("store_a", review);
    expect(fake.withdrawReview).toHaveBeenCalledWith("store_a", review, 1, { id: "member-123", name: "Test User" });
  });

  it("refuses another drafter", async () => {
    as("view", "planograms.draft");
    fake.reviewById.mockResolvedValueOnce({ id: "r1", sentBy: "someone-else" });
    expect(await withdrawReviewAction(review, 1)).toMatchObject({ status: "forbidden" });
    nothingWritten();
  });

  it("refuses a viewer, and a round that is not in the store", async () => {
    as("view");
    expect(await withdrawReviewAction(review, 1)).toMatchObject({ status: "forbidden" });
    as("view", "planograms.draft");
    fake.reviewById.mockResolvedValueOnce(null);
    expect(await withdrawReviewAction(review, 1)).toMatchObject({ status: "forbidden" });
    nothingWritten();
  });

  it("lets a publisher withdraw any round, without reading it", async () => {
    as("view", "planograms.publish");
    expect(await withdrawReviewAction(review, 1)).toEqual({ status: "saved" });
    expect(fake.reviewById).not.toHaveBeenCalled();
  });

  it("says what happened to a round already decided", async () => {
    as("view", "planograms.publish");
    fake.withdrawReview.mockResolvedValueOnce({ status: "already-decided", state: "withdrawn", by: "Jo" });
    expect(await withdrawReviewAction(review, 1)).toEqual({ status: "refused", message: "Already withdrawn by Jo" });
    fake.withdrawReview.mockResolvedValueOnce({ status: "not-found" });
    expect(await withdrawReviewAction(review, 1)).toMatchObject({ status: "refused" });
  });
});

describe("reviewHistoryAction", () => {
  it("needs view, and reads the fixture's planogram in the member's store", async () => {
    expect(await reviewHistoryAction(f, null)).toEqual([]);
    expect(fake.reviewHistory).not.toHaveBeenCalled();
    as("view");
    expect(await reviewHistoryAction(f, adj)).toEqual([{ id: "r1" }]);
    expect(fake.reviewHistory).toHaveBeenCalledWith("store_a", "plan", adj);
    expect(await reviewHistoryAction("nope", null)).toEqual([]);
  });
});
