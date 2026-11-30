import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ set: vi.fn() }));
vi.mock("@/app/(app)/account/status-actions", () => ({ setStatusAction: mocks.set }));

import { OwnStatusProvider, useOwnStatus } from "./own-status";
import { StatusPicker } from "./status-picker";

const ONLINE = { status: "online", statusText: null } as const;

beforeEach(() => {
  vi.clearAllMocks();
  mocks.set.mockResolvedValue({ status: "saved", statusAt: 1000 });
});

describe("StatusPicker", () => {
  it("saves a choice at once, keeping the text, and says Saved", async () => {
    const user = userEvent.setup();
    render(<StatusPicker initial={{ status: "online", statusText: "Hi" }} />);
    expect(screen.getByRole("button", { name: "Online" })).toHaveAttribute("aria-pressed", "true");
    await user.click(screen.getByRole("button", { name: "Do not disturb" }));
    expect(mocks.set).toHaveBeenCalledWith({ status: "dnd", statusText: "Hi" });
    await waitFor(() => expect(screen.getByRole("button", { name: "Do not disturb" })).toHaveAttribute("aria-pressed", "true"));
    expect(await screen.findByText("Saved")).toBeInTheDocument();
  });

  it("saves the text on Enter, and on blur, and clears it to null when emptied", async () => {
    const user = userEvent.setup();
    render(<StatusPicker initial={ONLINE} />);
    await user.type(screen.getByRole("textbox", { name: "Status text" }), "In a meeting{Enter}");
    expect(mocks.set).toHaveBeenCalledTimes(1);
    expect(mocks.set).toHaveBeenLastCalledWith({ status: "online", statusText: "In a meeting" });
    await user.clear(screen.getByRole("textbox", { name: "Status text" }));
    await user.tab();
    await waitFor(() => expect(mocks.set).toHaveBeenLastCalledWith({ status: "online", statusText: null }));
  });

  it("saves the text after a short pause without leaving the box", async () => {
    const user = userEvent.setup();
    render(<StatusPicker initial={ONLINE} />);
    await user.type(screen.getByRole("textbox", { name: "Status text" }), "Lunch");
    expect(mocks.set).not.toHaveBeenCalled();
    await waitFor(() => expect(mocks.set).toHaveBeenCalledWith({ status: "online", statusText: "Lunch" }), { timeout: 2000 });
  });

  it("refuses text over 60 characters without asking the server, and says so beside the box", () => {
    render(<StatusPicker initial={ONLINE} />);
    const box = screen.getByRole("textbox", { name: "Status text" });
    fireEvent.change(box, { target: { value: "x".repeat(61) } });
    fireEvent.blur(box);
    expect(mocks.set).not.toHaveBeenCalled();
    expect(screen.getByText("Keep it to 60 characters")).toBeInTheDocument();
  });

  it("shows the server's refusal inline, and a lost connection too, with no toast", async () => {
    const user = userEvent.setup();
    mocks.set.mockResolvedValueOnce({ status: "invalid" });
    render(<StatusPicker initial={ONLINE} />);
    await user.click(screen.getByRole("button", { name: "Away" }));
    expect(await screen.findByText("Couldn't save")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Online" })).toHaveAttribute("aria-pressed", "true");
    mocks.set.mockRejectedValueOnce(new Error("offline"));
    await user.click(screen.getByRole("button", { name: "Away" }));
    expect(await screen.findByText(/Check the connection/)).toBeInTheDocument();
  });

  it("shares a saved status with the shell so People can republish", async () => {
    const user = userEvent.setup();
    let seen = "";
    function Probe() {
      seen = useOwnStatus()!.own.status;
      return null;
    }
    render(
      <OwnStatusProvider initial={ONLINE}>
        <Probe />
        <StatusPicker initial={ONLINE} />
      </OwnStatusProvider>,
    );
    await user.click(screen.getByRole("button", { name: "Away" }));
    await waitFor(() => expect(seen).toBe("away"));
  });
});
