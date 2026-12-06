import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), toast: vi.fn(), deleteStore: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: mocks.push, refresh: mocks.refresh }) }));
vi.mock("@/lib/toast", () => ({ toast: mocks.toast }));
vi.mock("@/app/(app)/store/delete-action", () => ({ deleteStoreAction: mocks.deleteStore }));

import { DeleteStoreCard } from "./delete-store-card";

beforeEach(() => vi.clearAllMocks());

describe("DeleteStoreCard", () => {
  it("is a Delete store card that says who sees it", () => {
    render(<DeleteStoreCard storeId="s1" storeName="Downtown" counts={{ products: 2, planograms: 1, fixtures: 1, people: 3 }} />);
    expect(screen.getByRole("region", { name: "Delete store" })).toHaveTextContent("Only the Store Manager sees this.");
  });

  it("links to the upgrade request for this store, above the delete button", () => {
    render(<DeleteStoreCard storeId="s1" storeName="Downtown" counts={{ products: 2, planograms: 1, fixtures: 1, people: 3 }} />);
    const link = screen.getByRole("link", { name: "Make this store a company" });
    expect(link).toHaveAttribute("href", "/request-company?store=s1");
    expect(link.compareDocumentPosition(screen.getByRole("button", { name: "Delete store" })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("deletes with the typed name and password, toasts and opens the next store", async () => {
    mocks.deleteStore.mockResolvedValue({ status: "deleted", name: "Downtown" });
    const user = userEvent.setup();
    render(<DeleteStoreCard storeId="s1" storeName="Downtown" counts={{ products: 2, planograms: 1, fixtures: 1, people: 3 }} />);
    await user.click(screen.getByRole("button", { name: "Delete store" }));
    await user.type(screen.getByLabelText("Type the store's name to confirm"), "Downtown");
    await user.type(screen.getByLabelText("Your password"), "pw");
    await user.click(screen.getAllByRole("button", { name: "Delete store" }).at(-1)!);
    expect(mocks.deleteStore).toHaveBeenCalledWith("Downtown", "pw");
    expect(mocks.toast).toHaveBeenCalledWith({ tone: "success", title: "Downtown was deleted." });
    expect(mocks.push).toHaveBeenCalledWith("/home");
  });
});
