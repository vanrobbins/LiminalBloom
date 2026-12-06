// The delete dialog: the button waits for the typed name (and the password or reason), the server's refusal shows in it, and a delete hands the name on.

import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));

import { DeleteStoreDialog } from "./delete-store-dialog";

const counts = { products: 412, planograms: 38, fixtures: 9, people: 9 };
const submit = vi.fn();
const onDeleted = vi.fn();

function show(over: Partial<React.ComponentProps<typeof DeleteStoreDialog>> = {}) {
  render(<DeleteStoreDialog storeName="Downtown" counts={counts} inCompany={false} ask="password" opener={null} onClose={vi.fn()} submit={submit} onDeleted={onDeleted} {...over} />);
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("DeleteStoreDialog", () => {
  it("says what goes, with the counts", () => {
    show();
    expect(screen.getByText("This deletes Downtown for everyone: 412 products, 38 planograms, 9 people's access, its stock history and its images. It can't be undone.")).toBeInTheDocument();
  });

  it("says the company catalog stays for a company store", () => {
    show({ counts: null, inCompany: true });
    expect(screen.getByText(/its stock, places and images \(the company catalog stays\)/)).toBeInTheDocument();
  });

  it("keeps Delete store off until the name matches (trimmed, any case) and the password is typed", async () => {
    const user = userEvent.setup();
    show();
    const button = screen.getByRole("button", { name: "Delete store" });
    expect(button).toBeDisabled();
    await user.type(screen.getByLabelText("Type the store's name to confirm"), "downtow");
    await user.type(screen.getByLabelText("Your password"), "pw");
    expect(button).toBeDisabled();
    await user.type(screen.getByLabelText("Type the store's name to confirm"), "n ");
    expect(button).toBeEnabled();
  });

  it("sends the name and password, then tells the caller the store is gone", async () => {
    submit.mockResolvedValue({ status: "deleted", name: "Downtown" });
    const user = userEvent.setup();
    show();
    await user.type(screen.getByLabelText("Type the store's name to confirm"), "Downtown");
    await user.type(screen.getByLabelText("Your password"), "pw");
    await user.click(screen.getByRole("button", { name: "Delete store" }));
    expect(submit).toHaveBeenCalledWith({ typedName: "Downtown", password: "pw", reason: "" });
    expect(onDeleted).toHaveBeenCalledWith("Downtown");
  });

  it("shows a refusal in the dialog and does not call it deleted", async () => {
    submit.mockResolvedValue({ status: "refused", message: "That password isn't right.", field: "password" });
    const user = userEvent.setup();
    show();
    await user.type(screen.getByLabelText("Type the store's name to confirm"), "Downtown");
    await user.type(screen.getByLabelText("Your password"), "nope");
    await user.click(screen.getByRole("button", { name: "Delete store" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("That password isn't right.");
    expect(onDeleted).not.toHaveBeenCalled();
  });

  it("asks an admin for a reason, not a password", async () => {
    const user = userEvent.setup();
    show({ ask: "reason" });
    expect(screen.queryByLabelText("Your password")).toBeNull();
    await user.type(screen.getByLabelText("Type the store's name to confirm"), "Downtown");
    expect(screen.getByRole("button", { name: "Delete store" })).toBeDisabled();
    await user.type(screen.getByLabelText(/^Reason/), "Closed down");
    expect(screen.getByRole("button", { name: "Delete store" })).toBeEnabled();
  });
});
