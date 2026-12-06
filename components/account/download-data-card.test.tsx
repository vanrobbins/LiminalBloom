import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { DownloadDataCard } from "./download-data-card";

const action = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  URL.createObjectURL = vi.fn(() => "blob:x");
  URL.revokeObjectURL = vi.fn();
});

describe("DownloadDataCard", () => {
  it("waits for a password, then saves the file under the server's name", async () => {
    const user = userEvent.setup();
    action.mockResolvedValue({ status: "ok", filename: "liminal-bloom-2026-12-07.json", json: "{}" });
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    render(<DownloadDataCard action={action} />);
    const button = screen.getByRole("button", { name: "Download my data" });
    expect(button).toBeDisabled();
    await user.type(screen.getByLabelText("Your password"), "pw");
    await user.click(button);
    expect(action).toHaveBeenCalledWith("pw");
    await waitFor(() => expect(click).toHaveBeenCalled());
    expect(await screen.findByRole("status")).toHaveTextContent("Saved as liminal-bloom-2026-12-07.json.");
    expect(screen.getByLabelText("Your password")).toHaveValue("");
  });

  it("shows a refusal in words and saves nothing", async () => {
    const user = userEvent.setup();
    action.mockResolvedValue({ status: "refused", message: "That password isn't right." });
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    render(<DownloadDataCard action={action} />);
    await user.type(screen.getByLabelText("Your password"), "bad");
    await user.click(screen.getByRole("button", { name: "Download my data" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("That password isn't right.");
    expect(click).not.toHaveBeenCalled();
  });
});
