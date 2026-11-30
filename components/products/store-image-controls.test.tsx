import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const actions = vi.hoisted(() => ({ uploadStoreImage: vi.fn(), clearStoreImage: vi.fn() }));
vi.mock("@/app/(app)/products/image-actions", () => actions);
vi.mock("./resize-image", () => ({ resizeImage: vi.fn(async (file: File) => file) }));

import { StoreImageControls } from "./store-image-controls";

beforeEach(() => vi.clearAllMocks());

const png = () => new File(["x"], "a.png", { type: "image/png" });

describe("StoreImageControls", () => {
  it("uploads the chosen file as the store's own image", async () => {
    actions.uploadStoreImage.mockResolvedValue({ status: "saved", imageKey: "p1-abc.webp" });
    const onChanged = vi.fn();
    render(<StoreImageControls productId="p1" isOwn={false} onChanged={onChanged} />);
    await userEvent.setup().upload(screen.getByLabelText("Use our own image"), png());
    await waitFor(() => expect(onChanged).toHaveBeenCalledWith("p1-abc.webp", true));
    expect(actions.uploadStoreImage).toHaveBeenCalledWith("p1", expect.any(FormData));
  });

  it("shows the server's refusal beside the control", async () => {
    actions.uploadStoreImage.mockResolvedValue({ status: "error", message: "That image is over 2 MB." });
    render(<StoreImageControls productId="p1" isOwn={false} onChanged={() => {}} />);
    await userEvent.setup().upload(screen.getByLabelText("Use our own image"), png());
    expect(await screen.findByRole("alert")).toHaveTextContent("That image is over 2 MB.");
  });

  it("goes back to the company image", async () => {
    actions.clearStoreImage.mockResolvedValue({ status: "saved", imageKey: "" });
    const onChanged = vi.fn();
    render(<StoreImageControls productId="p1" isOwn onChanged={onChanged} />);
    await userEvent.setup().click(screen.getByRole("button", { name: "Use the company image" }));
    await waitFor(() => expect(onChanged).toHaveBeenCalledWith("", false));
    expect(actions.clearStoreImage).toHaveBeenCalledWith("p1");
  });
});
