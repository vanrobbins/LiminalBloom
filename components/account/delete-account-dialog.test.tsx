// The Delete account dialog: the button waits for the typed email and the password (and the code only when asked), the server's
// words show inside it, and a blocked delete lists what is in the way.

import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));

import { DeleteAccountDialog } from "./delete-account-dialog";

const submit = vi.fn();
const onDeleted = vi.fn();

function show(over: Partial<React.ComponentProps<typeof DeleteAccountDialog>> = {}) {
  render(<DeleteAccountDialog email="van@example.com" askCode={false} opener={null} onClose={vi.fn()} submit={submit} onDeleted={onDeleted} {...over} />);
}

beforeEach(() => vi.clearAllMocks());

describe("DeleteAccountDialog", () => {
  it("says what goes and what stays", () => {
    show();
    expect(screen.getByText(/your personal schedules/)).toBeInTheDocument();
    expect(screen.getByText(/Invitations you sent that are still open are cancelled/)).toBeInTheDocument();
    expect(screen.getByText(/work you did in a store stays with the store, under your name/)).toBeInTheDocument();
  });

  it("keeps Delete account off until the email matches (trimmed, any case) and the password is typed", async () => {
    const user = userEvent.setup();
    show();
    const button = screen.getByRole("button", { name: "Delete account" });
    expect(button).toBeDisabled();
    await user.type(screen.getByLabelText("Type your email to confirm"), "  Van@Example.com ");
    expect(button).toBeDisabled();
    await user.type(screen.getByLabelText("Your password"), "pw");
    expect(button).toBeEnabled();
  });

  it("asks for no code while the authenticator app is off", () => {
    show();
    expect(screen.queryByLabelText("Authenticator code")).not.toBeInTheDocument();
  });

  it("with the app on, shows the code field and waits for it", async () => {
    const user = userEvent.setup();
    show({ askCode: true });
    await user.type(screen.getByLabelText("Type your email to confirm"), "van@example.com");
    await user.type(screen.getByLabelText("Your password"), "pw");
    expect(screen.getByRole("button", { name: "Delete account" })).toBeDisabled();
    await user.type(screen.getByLabelText("Authenticator code"), "123456");
    expect(screen.getByRole("button", { name: "Delete account" })).toBeEnabled();
  });

  it("sends the three fields, and hands on when deleted", async () => {
    const user = userEvent.setup();
    submit.mockResolvedValue({ status: "deleted" });
    show({ askCode: true });
    await user.type(screen.getByLabelText("Type your email to confirm"), "van@example.com");
    await user.type(screen.getByLabelText("Your password"), "pw");
    await user.type(screen.getByLabelText("Authenticator code"), "123456");
    await user.click(screen.getByRole("button", { name: "Delete account" }));
    expect(submit).toHaveBeenCalledWith({ typedEmail: "van@example.com", password: "pw", code: "123456" });
    expect(onDeleted).toHaveBeenCalled();
  });

  it("shows the server's words for a wrong password", async () => {
    const user = userEvent.setup();
    submit.mockResolvedValue({ status: "refused", message: "That password isn't right.", field: "password" });
    show();
    await user.type(screen.getByLabelText("Type your email to confirm"), "van@example.com");
    await user.type(screen.getByLabelText("Your password"), "bad");
    await user.click(screen.getByRole("button", { name: "Delete account" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("That password isn't right.");
    expect(onDeleted).not.toHaveBeenCalled();
  });

  it("lists what blocks the delete with links, and deletes nothing", async () => {
    const user = userEvent.setup();
    submit.mockResolvedValue({ status: "blocked", blockers: { owns: ["Acme"], onlyManager: ["Downtown"], onlyMember: [], lastAdmin: false, paused: [] } });
    show();
    await user.type(screen.getByLabelText("Type your email to confirm"), "van@example.com");
    await user.type(screen.getByLabelText("Your password"), "pw");
    await user.click(screen.getByRole("button", { name: "Delete account" }));
    expect(await screen.findByText(/You own Acme/)).toBeInTheDocument();
    expect(screen.getByText(/only Store Manager of Downtown/)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Open Help" })).toBeNull();
    expect(screen.getByRole("link", { name: "Open Company" })).toHaveAttribute("href", "/company");
    expect(screen.getByRole("link", { name: "Open Store" })).toHaveAttribute("href", "/store");
    expect(onDeleted).not.toHaveBeenCalled();
  });

  it("sends a paused store's blocker to Help, with no Open Store link", async () => {
    const user = userEvent.setup();
    submit.mockResolvedValue({ status: "blocked", blockers: { owns: [], onlyManager: [], onlyMember: ["Mall"], lastAdmin: false, paused: ["Mall"] } });
    show();
    await user.type(screen.getByLabelText("Type your email to confirm"), "van@example.com");
    await user.type(screen.getByLabelText("Your password"), "pw");
    await user.click(screen.getByRole("button", { name: "Delete account" }));
    expect(await screen.findByText(/Mall is paused/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open Help" })).toHaveAttribute("href", "/help");
    expect(screen.queryByRole("link", { name: "Open Store" })).toBeNull();
  });
});
