import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ rotate: vi.fn(), refresh: vi.fn(), toast: vi.fn() }));

vi.mock("@/app/(app)/store/key-actions", () => ({ rotateStoreKeyAction: mocks.rotate }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: mocks.refresh }) }));
vi.mock("@/lib/toast", () => ({ toast: mocks.toast }));

import { EncryptionKeyCard } from "./encryption-key-card";

beforeEach(() => vi.clearAllMocks());

const LINE = "Key version 3 · made Dec 2 by Jo";

describe("EncryptionKeyCard", () => {
  it("shows the version line and a Rotate key button", () => {
    render(<EncryptionKeyCard version={3} line={LINE} />);
    expect(screen.getByRole("region", { name: "Encryption key" })).toBeInTheDocument();
    expect(screen.getByText(LINE)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Rotate key" })).toBeInTheDocument();
  });

  it("offers no button for a store with no key", () => {
    render(<EncryptionKeyCard version={null} line={null} />);
    expect(screen.getByText("This store has no encryption key to rotate.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Rotate key" })).toBeNull();
  });

  it("asks first, in the spec's words, and sends nothing until confirmed", async () => {
    const user = userEvent.setup();
    render(<EncryptionKeyCard version={3} line={LINE} />);
    await user.click(screen.getByRole("button", { name: "Rotate key" }));
    const dialog = screen.getByRole("dialog", { name: "Rotate the store's key?" });
    expect(dialog).toHaveTextContent("Saved secrets are locked again with a new key. Nobody is signed out and nothing else changes.");
    expect(mocks.rotate).not.toHaveBeenCalled();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(mocks.rotate).not.toHaveBeenCalled();
  });

  it("rotates with the version the page showed, toasts Key rotated and reloads", async () => {
    mocks.rotate.mockResolvedValue({ status: "saved", message: "Key rotated" });
    const user = userEvent.setup();
    render(<EncryptionKeyCard version={3} line={LINE} />);
    await user.click(screen.getByRole("button", { name: "Rotate key" }));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Rotate key" }));
    await waitFor(() => expect(mocks.rotate).toHaveBeenCalledWith(3));
    await waitFor(() => expect(mocks.toast).toHaveBeenCalledWith({ tone: "success", title: "Key rotated" }));
    expect(mocks.refresh).toHaveBeenCalled();
  });

  it("shows a stale refusal in the dialog, keeps it open, reloads the line and does not toast", async () => {
    mocks.rotate.mockResolvedValue({ status: "refused", message: "Someone else just rotated it. The page has the new version." });
    const user = userEvent.setup();
    render(<EncryptionKeyCard version={3} line={LINE} />);
    await user.click(screen.getByRole("button", { name: "Rotate key" }));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Rotate key" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Someone else just rotated it.");
    expect(mocks.refresh).toHaveBeenCalled();
    expect(mocks.toast).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });
});
