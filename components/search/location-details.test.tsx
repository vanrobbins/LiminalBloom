import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/app/(app)/products/status-actions", () => ({ changeStatus: vi.fn() }));

import { EMPTY_LAYOUT } from "@/lib/layout/types";
import type { SearchResult } from "@/lib/products/queries";

import { EVERYTHING } from "@/lib/access/test-guard";
import { LocationDetails } from "./location-details";

const result: SearchResult = {
  id: "p1", name: "High-Rise Pant", styleNumber: "HRP-01", brand: null, color: "Black", sizeRange: "24–34", status: "in_stock",
  version: 1, statusVersion: 1, categoryId: "c", categoryName: "Pants", imageKey: null, sizeIsOwn: false, swatch: null, texture: "solid",
  locations: [
    { id: "l1", productId: "p1", presentation: "folded", label: "Front table 1 · Left · Middle", detail: "0–2 ft from left · 0–2 ft from back", behind: null, floor: { fixtureId: "f1", faceId: "x", grid: { columns: 12, rows: 3 }, cells: { col: 0, row: 0, colSpan: 4, rowSpan: 2 } } },
    { id: "l2", productId: "p1", presentation: "folded", label: "Stockroom, bin B-12", detail: "", behind: null, floor: null },
  ],
};

describe("LocationDetails", () => {
  it("lists every place with its presentation, and a grid for each floor place", () => {
    render(<LocationDetails member={EVERYTHING} result={result} layout={EMPTY_LAYOUT} onChanged={() => {}} />);
    expect(screen.getByText("Front table 1 · Left · Middle")).toBeInTheDocument();
    expect(screen.getByText("0–2 ft from left · 0–2 ft from back")).toBeInTheDocument();
    expect(screen.getAllByText("Folded")).toHaveLength(2);
    expect(screen.getByText("Stockroom, bin B-12")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Front table 1 · Left · Middle, 0–2 ft from left · 0–2 ft from back" })).toBeInTheDocument();
  });

  it("links a floor place to its planogram, highlighting the product", () => {
    render(<LocationDetails member={EVERYTHING} result={result} layout={EMPTY_LAYOUT} onChanged={() => {}} />);
    expect(screen.getByRole("link", { name: "Open planogram" })).toHaveAttribute(
      "href",
      `/planograms/${result.locations[0].floor?.fixtureId}?product=${result.id}`,
    );
  });

  it("says plainly when a product has no place yet", () => {
    render(<LocationDetails member={EVERYTHING} result={{ ...result, locations: [] }} layout={EMPTY_LAYOUT} onChanged={() => {}} />);
    expect(screen.getByText("Not placed yet. It gets a place when it goes into a planogram.")).toBeInTheDocument();
  });

  it("shows a brand row when there is a brand, and leaves out the style row when there is no style number", () => {
    render(<LocationDetails member={EVERYTHING} result={{ ...result, brand: "Marlow", styleNumber: null }} layout={EMPTY_LAYOUT} onChanged={() => {}} />);
    expect(screen.getByText("Brand")).toBeInTheDocument();
    expect(screen.getByText("Marlow")).toBeInTheDocument();
    expect(screen.queryByText("Style")).toBeNull();
  });

  it("shows the style row, and no brand row, when only a style number is set", () => {
    render(<LocationDetails member={EVERYTHING} result={result} layout={EMPTY_LAYOUT} onChanged={() => {}} />);
    expect(screen.getByText("Style")).toBeInTheDocument();
    expect(screen.queryByText("Brand")).toBeNull();
  });
});
