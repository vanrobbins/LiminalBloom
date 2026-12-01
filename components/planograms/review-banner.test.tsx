// The review banner (0.7.5 spec 4.2-4.4): its words by state, and which actions each viewer gets.

import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const actions = vi.hoisted(() => ({ withdrawReviewAction: vi.fn(), requestChangesAction: vi.fn() }));
vi.mock("@/app/(app)/planograms/review-actions", () => actions);

import type { Round } from "@/lib/planograms/review";

import { ReviewBanner } from "./review-banner";

const NOW = "2026-12-01T12:00:00Z";
const round = (over: Partial<Round> = {}): Round => ({
  id: "r1",
  planogramId: "p1",
  adjustmentId: null,
  state: "waiting",
  draftVersion: 3,
  sentBy: "jo",
  sentByName: "Jo",
  sentNote: "Moved denim to eye level",
  decidedBy: null,
  decidedByName: null,
  decidedNote: null,
  decidedAt: null,
  draftEnded: false,
  publishedNumber: null,
  version: 1,
  createdAt: new Date("2026-12-01T10:00:00Z"),
  ...over,
});
const onPublish = vi.fn();
const onChanged = vi.fn();
const show = (over: Partial<Round>, viewerId: string, canPublish: boolean) => render(<ReviewBanner round={round(over)} now={NOW} viewerId={viewerId} canPublish={canPublish} onPublish={onPublish} onChanged={onChanged} />);
const button = (name: string) => screen.queryByRole("button", { name });

describe("ReviewBanner", () => {
  beforeEach(() => vi.clearAllMocks());

  it("says who sent it, when and the note", () => {
    show({}, "jo", false);
    expect(screen.getByTestId("review-banner")).toHaveTextContent("Sent for review by Jo, 2 h ago · 'Moved denim to eye level'");
  });

  it("the sender can only withdraw", () => {
    show({}, "jo", false);
    expect(button("Withdraw")).not.toBeNull();
    expect(button("Publish")).toBeNull();
    expect(button("Request changes")).toBeNull();
  });

  it("another drafter gets no actions", () => {
    show({}, "sam", false);
    expect(screen.getByTestId("review-banner")).toHaveTextContent("Sent for review by Jo");
    expect(screen.queryAllByRole("button")).toHaveLength(0);
  });

  it("a publisher can publish, request changes or withdraw", async () => {
    const user = userEvent.setup();
    show({}, "kim", true);
    for (const name of ["Publish", "Request changes", "Withdraw"]) expect(button(name), name).not.toBeNull();
    await user.click(screen.getByRole("button", { name: "Publish" }));
    expect(onPublish).toHaveBeenCalled();
  });

  it("withdrawing sends the review's own version and reloads the screen", async () => {
    actions.withdrawReviewAction.mockResolvedValue({ status: "saved" });
    const user = userEvent.setup();
    show({ version: 4 }, "jo", false);
    await user.click(screen.getByRole("button", { name: "Withdraw" }));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(actions.withdrawReviewAction).toHaveBeenCalledWith("r1", 4);
  });

  it("a withdraw someone else beat shows why, and reloads only after the words have been on screen a while", async () => {
    actions.withdrawReviewAction.mockResolvedValue({ status: "refused", message: "Already published by Sam" });
    const user = userEvent.setup();
    show({}, "jo", false);
    await user.click(screen.getByRole("button", { name: "Withdraw" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Already published by Sam");
    expect(onChanged).not.toHaveBeenCalled();
    await waitFor(() => expect(onChanged).toHaveBeenCalledWith(), { timeout: 4000 });
  }, 8000);

  it("a withdraw that went through says which way the round closed", async () => {
    actions.withdrawReviewAction.mockResolvedValue({ status: "saved" });
    const user = userEvent.setup();
    show({}, "jo", false);
    await user.click(screen.getByRole("button", { name: "Withdraw" }));
    await waitFor(() => expect(onChanged).toHaveBeenCalledWith("withdrawn"));
  });

  it("a refusal that is not about the round stays on the banner without reloading", async () => {
    actions.withdrawReviewAction.mockResolvedValue({ status: "forbidden", message: "Only the sender or a publisher can withdraw it." });
    const user = userEvent.setup();
    show({}, "jo", false);
    await user.click(screen.getByRole("button", { name: "Withdraw" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Only the sender");
    expect(onChanged).not.toHaveBeenCalled();
  });

  it("Request changes opens the dialog and sends the note with the round's version", async () => {
    actions.requestChangesAction.mockResolvedValue({ status: "saved" });
    const user = userEvent.setup();
    show({ version: 2 }, "kim", true);
    await user.click(screen.getByRole("button", { name: "Request changes" }));
    const dialog = await screen.findByRole("dialog", { name: "Request changes" });
    await user.type(within(dialog).getByRole("textbox"), "Swap the knit");
    await user.click(within(dialog).getByRole("button", { name: "Request changes" }));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(actions.requestChangesAction).toHaveBeenCalledWith("r1", 2, "Swap the knit");
  });

  it("after changes were requested it says so with the note, for everyone, and has no actions", () => {
    show({ state: "changes_requested", decidedByName: "Sam", decidedNote: "Swap the knit for the tee" }, "jo", false);
    const banner = screen.getByTestId("review-banner");
    expect(banner).toHaveAttribute("data-state", "changes_requested");
    expect(banner).toHaveTextContent("Changes requested by Sam · 'Swap the knit for the tee'");
    expect(screen.queryAllByRole("button")).toHaveLength(0);
  });
});
