// Send for review (0.7.5 spec 4.1): the changes preview, an optional note up to 300 characters, and pending saves flushed
// before the send, which carries the version the flush returned.

import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const review = vi.hoisted(() => ({ previewDraftAction: vi.fn(), sendForReviewAction: vi.fn() }));
vi.mock("@/app/(app)/planograms/review-actions", () => review);
const adjust = vi.hoisted(() => ({ previewAdjustmentAction: vi.fn() }));
vi.mock("@/app/(app)/planograms/adjust-actions", () => adjust);

import { ReviewSendDialog } from "./review-send-dialog";

const PREVIEW = { changes: [{ faceId: "f1", label: "Front", added: [{ productName: "Denim" }], removed: [], moved: [], recounted: [] }], isEmpty: false, issues: [] };
const onSent = vi.fn();
const onOpenChange = vi.fn();
function show(flush = vi.fn().mockResolvedValue(5), adjustmentId: string | null = null) {
  render(<ReviewSendDialog open onOpenChange={onOpenChange} fixtureId="fx" adjustmentId={adjustmentId} flush={flush} onSent={onSent} />);
  return flush;
}

describe("ReviewSendDialog", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    review.previewDraftAction.mockResolvedValue(PREVIEW);
  });

  it("shows the changes the draft would publish and an optional note", async () => {
    show();
    expect(await screen.findByText(/Front/)).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Note for the reviewer (optional)" })).toHaveAttribute("maxlength", "300");
    expect(screen.getByText("0 of 300")).toBeInTheDocument();
  });

  it("with marked placements it says so and Send stays off", async () => {
    review.previewDraftAction.mockResolvedValue({ ...PREVIEW, issues: [{ id: "p1", productName: "Denim", message: "Overlaps" }] });
    show();
    expect(await screen.findByText("Fix the marked placements before sending.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Send" })).toBeDisabled();
  });

  it("flushes pending saves first, then sends the version the flush returned with the note", async () => {
    const order: string[] = [];
    const flush = vi.fn(async () => {
      order.push("flush");
      return 7;
    });
    review.sendForReviewAction.mockImplementation(async () => {
      order.push("send");
      return { status: "sent", id: "r9", at: "2026-12-01T10:00:00.000Z", version: 8, noPublisher: false };
    });
    const user = userEvent.setup();
    show(flush);
    await screen.findByText(/Front/);
    await user.type(screen.getByRole("textbox"), "Moved denim");
    await user.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() => expect(onSent).toHaveBeenCalledWith({ id: "r9", at: "2026-12-01T10:00:00.000Z", version: 8 }));
    expect(order).toEqual(["flush", "send"]);
    expect(review.sendForReviewAction).toHaveBeenCalledWith("fx", null, 7, "Moved denim");
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("with no draft left after the flush nothing is sent", async () => {
    const user = userEvent.setup();
    show(vi.fn().mockResolvedValue(null));
    await screen.findByText(/Front/);
    await user.click(screen.getByRole("button", { name: "Send" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("The draft changed. Check it, then send again.");
    expect(review.sendForReviewAction).not.toHaveBeenCalled();
  });

  it("a refusal stays in the dialog", async () => {
    review.sendForReviewAction.mockResolvedValue({ status: "refused", message: "The draft changed. Check it, then send again." });
    const user = userEvent.setup();
    show();
    await screen.findByText(/Front/);
    await user.click(screen.getByRole("button", { name: "Send" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("The draft changed");
    expect(onSent).not.toHaveBeenCalled();
  });

  it("with nobody able to publish, it tells them after sending and waits for Done", async () => {
    review.sendForReviewAction.mockResolvedValue({ status: "sent", noPublisher: true, message: "No one here can publish yet. A manager can give a role 'Publish planograms'." });
    const user = userEvent.setup();
    show();
    await screen.findByText(/Front/);
    await user.click(screen.getByRole("button", { name: "Send" }));
    expect(await screen.findByText(/No one here can publish yet/)).toBeInTheDocument();
    expect(onSent).toHaveBeenCalled();
    expect(onOpenChange).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Done" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("a Quick Adjust reads its own preview and sends against the adjustment", async () => {
    adjust.previewAdjustmentAction.mockResolvedValue({ changes: PREVIEW.changes });
    review.sendForReviewAction.mockResolvedValue({ status: "sent", noPublisher: false });
    const user = userEvent.setup();
    show(vi.fn().mockResolvedValue(2), "adj1");
    await screen.findByText(/Front/);
    expect(adjust.previewAdjustmentAction).toHaveBeenCalledWith("fx", "draft");
    expect(review.previewDraftAction).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() => expect(review.sendForReviewAction).toHaveBeenCalledWith("fx", "adj1", 2, ""));
  });
});
