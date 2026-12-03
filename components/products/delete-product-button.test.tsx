import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const actions = vi.hoisted(() => ({ removeProduct: vi.fn() }));
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
const toasts = vi.hoisted(() => ({ toast: vi.fn() }));
vi.mock("@/app/(app)/products/actions", () => actions);
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/lib/toast", () => toasts);

import { DeleteProductButton } from "./delete-product-button";

beforeEach(() => vi.clearAllMocks());

describe("DeleteProductButton", () => {
  describe("loading state", () => {
    it("disables button while deleting", async () => {
      const user = userEvent.setup();
      let resolveFn: () => void;
      actions.removeProduct.mockReturnValue(new Promise((resolve) => { resolveFn = () => resolve({ status: "saved" }); }));
      render(<DeleteProductButton productId="p1" version={1} name="Shorts" />);

      await user.click(screen.getByRole("button", { name: "Delete product" }));
      const deleteBtn = within(screen.getByRole("dialog")).getByRole("button", { name: "Delete product" });
      await user.click(deleteBtn);

      expect(deleteBtn).toBeDisabled();
      resolveFn!();
      await vi.waitFor(() => expect(deleteBtn).not.toBeDisabled());
    });
  });

  describe("success flow", () => {
    it("shows success toast and navigates on successful delete", async () => {
      const user = userEvent.setup();
      actions.removeProduct.mockResolvedValueOnce({ status: "saved" });
      render(<DeleteProductButton productId="p1" version={1} name="Jacket" />);

      await user.click(screen.getByRole("button", { name: "Delete product" }));
      await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Delete product" }));

      expect(toasts.toast).toHaveBeenCalledWith(expect.objectContaining({ tone: "success", title: "Deleted Jacket" }));
      expect(router.push).toHaveBeenCalledWith("/products");
    });

  });

  describe("the dialog's wording", () => {
    const open = async (ui: React.ReactElement) => {
      render(ui);
      await userEvent.setup().click(screen.getByRole("button", { name: "Delete product" }));
      return screen.getByRole("dialog");
    };

    it("says a standalone store's places go with the product", async () => {
      expect(await open(<DeleteProductButton productId="p1" version={1} name="Jacket" />)).toHaveTextContent("Its places on fixtures and in the stockroom go with it.");
    });

    it("says a company product is refused while placed, in a company store's screens", async () => {
      const dialog = await open(<DeleteProductButton productId="p1" version={1} name="Jacket" inCompanyStore />);
      expect(dialog).toHaveTextContent("It can't be deleted while it is placed in any store.");
      expect(dialog).not.toHaveTextContent("go with it");
    });
  });

  describe("a company catalog's delete", () => {
    it("shows the refusal while the product is placed and stays open", async () => {
      const user = userEvent.setup();
      actions.removeProduct.mockResolvedValueOnce({ status: "placed", message: "Placed in 3 stores. Stores must stop carrying it first, or use Force delete." });
      render(<DeleteProductButton productId="p1" version={1} name="Jacket" />);

      await user.click(screen.getByRole("button", { name: "Delete product" }));
      await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Delete product" }));

      expect(await screen.findByRole("alert")).toHaveTextContent("Placed in 3 stores. Stores must stop carrying it first, or use Force delete.");
      expect(router.push).not.toHaveBeenCalled();
    });
  });

  describe("error handling", () => {
    it("shows error toast when the delete throws", async () => {
      const user = userEvent.setup();
      actions.removeProduct.mockRejectedValueOnce(new Error("offline"));
      render(<DeleteProductButton productId="p1" version={1} name="Pant" />);

      await user.click(screen.getByRole("button", { name: "Delete product" }));
      await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Delete product" }));

      expect(toasts.toast).toHaveBeenCalledWith(expect.objectContaining({ tone: "error", title: "Couldn't delete" }));
      expect(router.push).not.toHaveBeenCalled();
    });

    it("keeps dialog open and button enabled after error", async () => {
      const user = userEvent.setup();
      actions.removeProduct.mockRejectedValueOnce(new Error("offline"));
      render(<DeleteProductButton productId="p1" version={1} name="Pant" />);

      await user.click(screen.getByRole("button", { name: "Delete product" }));
      const deleteBtn = within(screen.getByRole("dialog")).getByRole("button", { name: "Delete product" });
      await user.click(deleteBtn);

      await vi.waitFor(() => expect(deleteBtn).toBeEnabled());
      expect(screen.getByRole("dialog")).toBeInTheDocument();
    });

    it("shows conflict toast, refreshes and stays put on version conflict", async () => {
      const user = userEvent.setup();
      actions.removeProduct.mockResolvedValueOnce({ status: "conflict" });
      render(<DeleteProductButton productId="p1" version={1} name="Shoes" />);

      await user.click(screen.getByRole("button", { name: "Delete product" }));
      await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Delete product" }));

      expect(toasts.toast).toHaveBeenCalledWith(expect.objectContaining({ tone: "error", title: "Changed on another device" }));
      expect(router.refresh).toHaveBeenCalled();
      expect(router.push).not.toHaveBeenCalled();
      await vi.waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    });

  });
});

describe("DeleteProductButton confirm", () => {
  it("puts Cancel beside the danger action and gives Cancel the focus", async () => {
    const user = userEvent.setup();
    render(<DeleteProductButton productId="p1" version={1} name="Shorts" />);
    await user.click(screen.getByRole("button", { name: "Delete product" }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByRole("button", { name: "Cancel" })).toHaveFocus();
    expect(within(dialog).getByRole("button", { name: "Delete product" })).toBeInTheDocument();
  });
});
