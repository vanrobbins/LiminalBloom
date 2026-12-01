import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const actions = vi.hoisted(() => ({ forceDeletePreview: vi.fn(), forceRemoveProduct: vi.fn() }));
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("@/app/(app)/products/catalog-delete-actions", () => actions);
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/lib/toast", () => ({ toast: vi.fn() }));

import { ForceDeleteProductButton } from "./force-delete-product-button";

beforeEach(() => vi.clearAllMocks());

const typedLabel = "Type the product's name to confirm";

describe("ForceDeleteProductButton", () => {
  it("names the reach and waits for the typed name", async () => {
    actions.forceDeletePreview.mockResolvedValue({ status: "ok", stores: 3, planograms: 5, locations: 2 });
    actions.forceRemoveProduct.mockResolvedValue({ status: "saved" });
    const user = userEvent.setup();
    render(<ForceDeleteProductButton productId="p1" version={4} name="Jacket" />);
    await user.click(screen.getByRole("button", { name: "Force delete" }));
    const dialog = await screen.findByRole("dialog");
    expect(await within(dialog).findByText(/Placed in 3 stores: removes it from 5 planograms and 2 locations\./)).toBeInTheDocument();
    const confirm = within(dialog).getByRole("button", { name: "Force delete product" });
    expect(confirm).toBeDisabled();
    await user.type(within(dialog).getByLabelText(typedLabel), "Jacket");
    await user.click(confirm);
    expect(actions.forceRemoveProduct).toHaveBeenCalledWith("p1", 4, "Jacket");
    expect(router.push).toHaveBeenCalledWith("/products");
  });

  it("shows the server's name refusal", async () => {
    actions.forceDeletePreview.mockResolvedValue({ status: "ok", stores: 0, planograms: 0, locations: 0 });
    actions.forceRemoveProduct.mockResolvedValue({ status: "name-mismatch", message: "That is not the product's name. Type it exactly to force delete." });
    const user = userEvent.setup();
    render(<ForceDeleteProductButton productId="p1" version={4} name="Jacket" />);
    await user.click(screen.getByRole("button", { name: "Force delete" }));
    const dialog = await screen.findByRole("dialog");
    await within(dialog).findByText(/isn't placed in any store/);
    await user.type(within(dialog).getByLabelText(typedLabel), "Jaket");
    await user.click(within(dialog).getByRole("button", { name: "Force delete product" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("That is not the product's name");
    expect(router.push).not.toHaveBeenCalled();
  });
});
