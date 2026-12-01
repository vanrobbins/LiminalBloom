import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";

import type { ColorwayCard } from "@/lib/products/colorways";
import type { SearchResult } from "@/lib/products/queries";

vi.mock("@/app/(app)/products/carry-actions", () => ({ carry: vi.fn() }));
vi.mock("@/app/(app)/products/actions", () => ({ removeProduct: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));

import { SearchResults } from "./search-results";

const base = { name: "Linen pant", styleNumber: null, brand: null, sizeRange: "", sizeIsOwn: false, swatch: null, texture: "solid" as const, version: 1, statusVersion: 1, categoryId: "c", categoryName: "Pants", imageKey: null };
const place = (id: string, label: string) => ({ id: `l-${id}`, productId: id, presentation: "side_hung" as const, label, detail: "", behind: null, floor: null });
const navy: ColorwayCard = { ...base, id: "navy", color: "Navy", status: "in_stock", carried: true, locations: [place("navy", "Wall bay 1")] };
const olive: ColorwayCard = { ...base, id: "olive", color: "Olive", status: "sold_out", carried: true, locations: [place("olive", "Stockroom, bin B-2")] };
const tan: ColorwayCard = { ...base, id: "tan", color: "Tan", status: "in_stock", carried: false, locations: [] };
const style: SearchResult = { ...navy, adjustedOff: [], colorways: [navy, olive, tan], styleId: "s1" };

function Harness({ onCarried }: { onCarried?: () => void }) {
  const [picked, setPicked] = useState<Record<string, string>>({});
  return (
    <SearchResults results={[style]} query="" hasFilters={false} onOpen={vi.fn()} onClear={vi.fn()} picked={picked} onPick={(card, id) => setPicked((p) => ({ ...p, [card]: id }))} onCarried={onCarried} />
  );
}

describe("a style's card", () => {
  it("is one card that opens on the first colorway, with a dot per colorway", () => {
    render(<Harness />);
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
    expect(screen.getByText("Wall bay 1")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Navy" })).toHaveAttribute("aria-pressed", "true");
  });

  it("switches the status chip and location in place when a dot is tapped", async () => {
    render(<Harness />);
    await userEvent.click(screen.getByRole("button", { name: "Olive" }));
    const card = screen.getByRole("listitem");
    expect(within(card).getByText("Stockroom, bin B-2")).toBeInTheDocument();
    expect(within(card).queryByText("Wall bay 1")).toBeNull();
    expect(within(card).getByText("Sold out")).toBeInTheDocument();
  });

  it("shows an uncarried colorway as not carried, with Carry on it, and never as carried", async () => {
    render(<Harness onCarried={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Tan" })).toHaveAttribute("data-hollow", "true");
    expect(screen.queryByRole("button", { name: "Carry Linen pant" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Tan" }));
    const card = screen.getByRole("listitem");
    expect(within(card).getByText("Not carried here")).toBeInTheDocument();
    expect(within(card).queryByText("In stock")).toBeNull();
    expect(within(card).getByRole("button", { name: "Carry Linen pant" })).toBeInTheDocument();
  });

  it("a style of one has no dots", () => {
    const { colorways, styleId, ...single } = style;
    void colorways;
    void styleId;
    render(<SearchResults results={[single]} query="" hasFilters={false} onOpen={vi.fn()} onClear={vi.fn()} />);
    expect(screen.queryByRole("group", { name: /Colorways/ })).toBeNull();
  });
});
