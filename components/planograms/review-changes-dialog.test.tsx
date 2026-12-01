// Request changes (0.7.5 spec 4.3): the note is required and limited to 300 characters; a refusal stays in the dialog.

import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const actions = vi.hoisted(() => ({ requestChangesAction: vi.fn() }));
vi.mock("@/app/(app)/planograms/review-actions", () => actions);

import type { Round } from "@/lib/planograms/review";

import { ReviewChangesDialog } from "./review-changes-dialog";

const round = { id: "r1", sentByName: "Jo", version: 3 } as Round;
const onSent = vi.fn();
const show = () => render(<ReviewChangesDialog open onOpenChange={vi.fn()} round={round} onSent={onSent} />);

describe("ReviewChangesDialog", () => {
  beforeEach(() => vi.clearAllMocks());

  it("the button waits for a note, and a blank one does not count", async () => {
    const user = userEvent.setup();
    show();
    const send = screen.getByRole("button", { name: "Request changes" });
    expect(send).toBeDisabled();
    await user.type(screen.getByRole("textbox"), "   ");
    expect(send).toBeDisabled();
    await user.type(screen.getByRole("textbox"), "Swap it");
    expect(send).toBeEnabled();
  });

  it("stops at 300 characters and counts them", () => {
    show();
    expect(screen.getByRole("textbox")).toHaveAttribute("maxlength", "300");
    expect(screen.getByText("0 of 300")).toBeInTheDocument();
  });

  it("sends the note against the round's version", async () => {
    actions.requestChangesAction.mockResolvedValue({ status: "saved" });
    const user = userEvent.setup();
    show();
    await user.type(screen.getByRole("textbox"), "Swap it");
    await user.click(screen.getByRole("button", { name: "Request changes" }));
    await waitFor(() => expect(onSent).toHaveBeenCalled());
    expect(actions.requestChangesAction).toHaveBeenCalledWith("r1", 3, "Swap it");
  });

  it("a refusal stays in the dialog and nothing reloads", async () => {
    actions.requestChangesAction.mockResolvedValue({ status: "refused", message: "Already published by Sam" });
    const user = userEvent.setup();
    show();
    await user.type(screen.getByRole("textbox"), "Swap it");
    await user.click(screen.getByRole("button", { name: "Request changes" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Already published by Sam");
    expect(onSent).not.toHaveBeenCalled();
  });
});
