import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type { SizeRow } from "@/lib/products/colorways";

import { labelProblem, SizesEditor } from "./sizes-editor";

const saved = { status: "saved" as const };
function actions() {
  return {
    addSizes: vi.fn(async (_p: unknown, entries: unknown) => ({ status: "saved" as const, ids: (entries as unknown[]).map((_, i) => `new-${i}`) })),
    renameSize: vi.fn(async () => saved),
    setSizeSku: vi.fn(async () => saved),
    reorderSizes: vi.fn(async () => saved),
    deleteSize: vi.fn(async () => saved),
  };
}
const sizes: SizeRow[] = [
  { id: "a", label: "30", sku: null, position: 0 },
  { id: "b", label: "32", sku: "P-32", position: 1 },
];

describe("labelProblem", () => {
  it("refuses an empty, over-long or repeated size and passes the rest", () => {
    expect(labelProblem("  ", [])).toBe("Enter a size.");
    expect(labelProblem("x".repeat(21), [])).toBe("Keep the size under 20 characters.");
    expect(labelProblem("xl", ["XL"])).toBe("This colorway already has that size.");
    expect(labelProblem("34", ["30", "32"])).toBeNull();
  });
});

describe("SizesEditor", () => {
  it("adds a size with its SKU and shows it", async () => {
    const a = actions();
    render(<SizesEditor productId="p" sizes={sizes} actions={a} />);
    await userEvent.type(screen.getByLabelText("New size"), "34");
    await userEvent.type(screen.getByLabelText("New size SKU"), "P-34");
    await userEvent.click(screen.getByRole("button", { name: "Add size" }));
    expect(a.addSizes).toHaveBeenCalledWith("p", [{ label: "34", sku: "P-34" }]);
    expect(await screen.findByLabelText("Size 34")).toBeInTheDocument();
  });

  it("checks a size before sending it: empty, repeated and too long", async () => {
    const a = actions();
    render(<SizesEditor productId="p" sizes={sizes} actions={a} />);
    await userEvent.click(screen.getByRole("button", { name: "Add size" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Enter a size.");
    await userEvent.type(screen.getByLabelText("New size"), "30");
    await userEvent.click(screen.getByRole("button", { name: "Add size" }));
    expect(screen.getByRole("alert")).toHaveTextContent("already has that size");
    await userEvent.clear(screen.getByLabelText("New size"));
    await userEvent.type(screen.getByLabelText("New size"), "x".repeat(21));
    await userEvent.click(screen.getByRole("button", { name: "Add size" }));
    expect(screen.getByRole("alert")).toHaveTextContent("under 20 characters");
    expect(a.addSizes).not.toHaveBeenCalled();
  });

  it("offers the size range's sizes as chips, minus those it has, and adds one on a tap", async () => {
    const a = actions();
    render(<SizesEditor productId="p" sizes={[{ id: "m", label: "M", sku: null, position: 0 }]} rangeText="XS–XL" actions={a} />);
    expect(screen.queryByRole("button", { name: "M" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "XL" }));
    expect(a.addSizes).toHaveBeenCalledWith("p", [{ label: "XL", sku: null }]);
    await userEvent.click(screen.getByRole("button", { name: "Add all" }));
    expect(a.addSizes).toHaveBeenLastCalledWith("p", [
      { label: "XS", sku: null },
      { label: "S", sku: null },
      { label: "L", sku: null },
    ]);
  });

  it("renames on leaving the field, and says what the server refused", async () => {
    const a = actions();
    a.renameSize.mockResolvedValueOnce({ status: "invalid", field: "label", message: "This colorway already has that size." } as never);
    render(<SizesEditor productId="p" sizes={sizes} actions={a} />);
    const field = screen.getByLabelText("Size 30");
    await userEvent.clear(field);
    await userEvent.type(field, "31");
    await userEvent.tab();
    expect(a.renameSize).toHaveBeenCalledWith("a", "31");
    expect(await screen.findByRole("alert")).toHaveTextContent("already has that size");
  });

  it("saves a SKU, reorders, and shows the refusal when a size has stock", async () => {
    const a = actions();
    render(<SizesEditor productId="p" sizes={sizes} actions={a} />);
    await userEvent.type(screen.getByLabelText("SKU for 30"), "P-30");
    await userEvent.tab();
    expect(a.setSizeSku).toHaveBeenCalledWith("a", "P-30");
    await userEvent.click(screen.getByRole("button", { name: "Move 32 up" }));
    expect(a.reorderSizes).toHaveBeenCalledWith("p", ["b", "a"]);
    a.deleteSize.mockResolvedValueOnce({ status: "invalid", field: "size", message: "This size has stock history." } as never);
    await userEvent.click(screen.getByRole("button", { name: "Delete size 30" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("stock history");
    expect(screen.getByLabelText("Size 30")).toBeInTheDocument();
  });
});

describe("SizesEditor widths", () => {
  it("gives the size and SKU inputs their own width, not full width, so the add row fits one line", () => {
    render(<SizesEditor productId="p" sizes={sizes} rangeText="" actions={actions()} />);
    expect(screen.getByLabelText("New size")).toHaveClass("w-24");
    expect(screen.getByLabelText("New size")).not.toHaveClass("w-full");
    expect(screen.getByLabelText("New size SKU")).not.toHaveClass("w-full");
  });
});
