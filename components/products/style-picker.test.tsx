import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type { StyleOption } from "@/lib/products/style-options";

import { applyStyleChoice, StylePicker } from "./style-picker";

const pants = "11111111-1111-4111-8111-111111111111";
const tops = "22222222-2222-4222-8222-222222222222";
const styles: StyleOption[] = [
  { id: "s-pant", name: "Linen pant", styleNumber: "4471", version: 1, colorways: 3, categoryId: pants },
  { id: "s-tee", name: "Rise tee", styleNumber: null, version: 1, colorways: 1, categoryId: tops },
];

describe("StylePicker", () => {
  it("offers none, the styles of this category, and a new style for a product with none", async () => {
    const onChange = vi.fn();
    render(<StylePicker styles={styles} currentId={null} categoryId={pants} value={{ kind: "none" }} onChange={onChange} />);
    expect(screen.getByRole("combobox", { name: "Style" })).toHaveValue("none");
    expect(screen.getByRole("option", { name: "Linen pant · 4471 (3 colorways)" })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: /Rise tee/ })).toBeNull();
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Style" }), "s-pant");
    expect(onChange).toHaveBeenLastCalledWith({ kind: "existing", styleId: "s-pant" });
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Style" }), "new");
    expect(onChange).toHaveBeenLastCalledWith({ kind: "new" });
  });

  it("keeps the product's own style listed and has no new-style choice once it is in one", () => {
    render(<StylePicker styles={styles} currentId="s-tee" categoryId={pants} value={{ kind: "existing", styleId: "s-tee" }} onChange={vi.fn()} />);
    expect(screen.getByRole("option", { name: "Rise tee (1 colorway)" })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: /New style/ })).toBeNull();
  });

  it("says why a refused choice was refused", () => {
    render(<StylePicker styles={styles} currentId={null} categoryId={pants} value={{ kind: "none" }} onChange={vi.fn()} error="Colorways of a style share a category." />);
    expect(screen.getByRole("alert")).toHaveTextContent("share a category");
  });
});

describe("applyStyleChoice", () => {
  const saved = { status: "saved" as const };
  const actions = () => ({
    createStyle: vi.fn(async () => ({ status: "saved" as const, styleId: "new" })),
    addToStyle: vi.fn(async () => saved),
    removeFromStyle: vi.fn(async () => saved),
  });

  it("does nothing when the choice is where the product already is", async () => {
    const a = actions();
    expect(await applyStyleChoice(a, "p", null, { kind: "none" })).toBeNull();
    expect(await applyStyleChoice(a, "p", "s1", { kind: "existing", styleId: "s1" })).toBeNull();
    expect(a.createStyle).not.toHaveBeenCalled();
    expect(a.addToStyle).not.toHaveBeenCalled();
    expect(a.removeFromStyle).not.toHaveBeenCalled();
  });

  it("makes a new style, joins one, leaves one, or moves between two", async () => {
    const a = actions();
    await applyStyleChoice(a, "p", null, { kind: "new" });
    expect(a.createStyle).toHaveBeenCalledWith("p");
    await applyStyleChoice(a, "p", null, { kind: "existing", styleId: "s2" });
    expect(a.addToStyle).toHaveBeenLastCalledWith("p", "s2");
    await applyStyleChoice(a, "p", "s1", { kind: "none" });
    expect(a.removeFromStyle).toHaveBeenLastCalledWith("p");
    a.removeFromStyle.mockClear();
    a.addToStyle.mockClear();
    await applyStyleChoice(a, "p", "s1", { kind: "existing", styleId: "s2" });
    expect(a.removeFromStyle).toHaveBeenCalledWith("p");
    expect(a.addToStyle).toHaveBeenCalledWith("p", "s2");
  });

  it("returns the refusal's words, and stops before joining when leaving failed", async () => {
    const a = actions();
    a.addToStyle.mockResolvedValueOnce({ status: "invalid", field: "categoryId", message: "Colorways of a style share a category." } as never);
    expect(await applyStyleChoice(a, "p", null, { kind: "existing", styleId: "s2" })).toBe("Colorways of a style share a category.");
    a.removeFromStyle.mockResolvedValueOnce({ status: "forbidden" } as never);
    a.addToStyle.mockClear();
    expect(await applyStyleChoice(a, "p", "s1", { kind: "existing", styleId: "s2" })).toBe("Your role can't change styles.");
    expect(a.addToStyle).not.toHaveBeenCalled();
  });
});
