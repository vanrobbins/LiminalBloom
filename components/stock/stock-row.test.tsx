import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ change: vi.fn() }));
vi.mock("@/app/(app)/products/status-actions", () => ({ changeStatus: mocks.change }));

import type { ProductRow } from "@/lib/products/queries";

import { StockRow } from "./stock-row";

const product = (status: string, quantity: number | null, sold: number | null = null) =>
  ({ id: "p1", status, statusVersion: 3, stock: { quantity, sold, arrivedToday: 0 } }) as unknown as ProductRow;
const stocker = { switches: ["view", "products.stock"] as never };
const viewer = { switches: ["view"] as never };

beforeEach(() => vi.clearAllMocks());

describe("StockRow", () => {
  it("reads the number and sold last week, no hint when they agree", () => {
    render(<StockRow product={product("in_stock", 6, 4)} member={stocker} onChanged={vi.fn()} />);
    expect(screen.getByText("6 on hand · sold 4 last week")).toBeInTheDocument();
    expect(document.querySelector("[data-stock-hint]")).toBeNull();
  });

  it("reads No log yet with no hint", () => {
    render(<StockRow product={product("sold_out", null)} member={stocker} onChanged={vi.fn()} />);
    expect(screen.getByText("No log yet")).toBeInTheDocument();
    expect(document.querySelector("[data-stock-hint]")).toBeNull();
  });

  it("hints 0 on hand but in stock, and the fix marks it sold out with the status version", async () => {
    const user = userEvent.setup();
    const onChanged = vi.fn();
    mocks.change.mockResolvedValue({ status: "saved", version: 4 });
    render(<StockRow product={product("in_stock", 0)} member={stocker} onChanged={onChanged} />);
    expect(screen.getByText("0 on hand, but marked in stock")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Mark sold out" }));
    expect(mocks.change).toHaveBeenCalledWith("p1", 3, "sold_out");
    await waitFor(() => expect(onChanged).toHaveBeenCalledWith(expect.objectContaining({ status: "sold_out", statusVersion: 4 })));
  });

  it("hints stock on a sold out product with a Back in stock fix", async () => {
    const user = userEvent.setup();
    mocks.change.mockResolvedValue({ status: "saved", version: 4 });
    render(<StockRow product={product("sold_out", 5)} member={stocker} onChanged={vi.fn()} />);
    expect(screen.getByText("5 on hand, but marked sold out")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Back in stock" }));
    expect(mocks.change).toHaveBeenCalledWith("p1", 3, "in_stock");
  });

  it("shows the hint without the fix to someone who cannot change status", () => {
    render(<StockRow product={product("in_stock", 0)} member={viewer} onChanged={vi.fn()} />);
    expect(screen.getByText("0 on hand, but marked in stock")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Mark sold out" })).not.toBeInTheDocument();
  });

  it("says so when the status changed on another device", async () => {
    const user = userEvent.setup();
    mocks.change.mockResolvedValue({ status: "conflict", product: undefined });
    render(<StockRow product={product("in_stock", 0)} member={stocker} onChanged={vi.fn()} />);
    await user.click(screen.getByRole("button", { name: "Mark sold out" }));
    expect(await screen.findByText(/Changed on another device/)).toBeInTheDocument();
  });
});
