// Review history (0.7.5 spec 5.2): rounds newest first, each with how it ended.

import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const actions = vi.hoisted(() => ({ reviewHistoryAction: vi.fn() }));
vi.mock("@/app/(app)/planograms/review-actions", () => actions);

import type { Round } from "@/lib/planograms/review";

import { ReviewHistory, ReviewRounds } from "./review-history";

const round = (over: Partial<Round>): Round => ({
  id: "r",
  planogramId: "p",
  adjustmentId: null,
  state: "waiting",
  draftVersion: 1,
  sentBy: "jo",
  sentByName: "Jo",
  sentNote: null,
  decidedBy: null,
  decidedByName: null,
  decidedNote: null,
  decidedAt: null,
  draftEnded: false,
  publishedNumber: null,
  version: 1,
  createdAt: new Date("2026-11-30T15:00:00Z"),
  ...over,
});

describe("review history", () => {
  beforeEach(() => vi.clearAllMocks());

  it("lists each round as it was sent and how it ended, in the order given", () => {
    render(
      <ReviewRounds
        rounds={[
          round({ id: "b", state: "waiting", sentNote: "Second try" }),
          round({ id: "a", state: "changes_requested", sentNote: "First try", decidedByName: "Sam", decidedNote: "Swap the knit" }),
        ]}
      />,
    );
    const rows = screen.getAllByTestId("review-round");
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent("Sent by Jo · Nov 30 · Second try");
    expect(rows[0]).toHaveTextContent("Waiting for review");
    expect(rows[1]).toHaveTextContent("Sent by Jo · Nov 30 · First try");
    expect(rows[1]).toHaveTextContent("Changes requested by Sam · Swap the knit");
  });

  it("says so when nothing was sent", () => {
    render(<ReviewRounds rounds={[]} />);
    expect(screen.getByText("Nothing has been sent for review yet.")).toBeInTheDocument();
  });

  it("the dialog reads the history for its draft when it opens", async () => {
    actions.reviewHistoryAction.mockResolvedValue([round({ state: "published", decidedByName: "Sam" })]);
    render(<ReviewHistory open onOpenChange={vi.fn()} fixtureId="fx" adjustmentId="adj1" />);
    expect(await screen.findByText("Published by Sam")).toBeInTheDocument();
    expect(actions.reviewHistoryAction).toHaveBeenCalledWith("fx", "adj1");
  });
});
