import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { spotKey } from "@/lib/planograms/adjust";
import type { PlanogramScope, SnapshotEntry } from "@/lib/planograms/types";

import { PrintablePlanogram, type PrintablePlanogramProps } from "./printable-planogram";

const front = { faceId: "f1", fixtureId: "fx", fixtureName: "Rack 2", fixtureType: "rack" as const, side: "front" as const, setSide: null, label: "Front", columns: 12, rows: 3 };
const back = { ...front, faceId: "f2", side: "back" as const, label: "Back" };
const scope: PlanogramScope = { fixtureId: "fx", fixtureName: "Rack 2", isSet: false, faces: [front, back] };
const entry = (over: Partial<SnapshotEntry>): SnapshotEntry => ({ faceId: "f1", faceLabel: "Front", side: "front", fixtureId: "fx", fixtureName: "Rack 2", productId: "p", productName: "Pant", styleNumber: "S1", presentation: "folded", col: 0, row: 0, colSpan: 2, rowSpan: 1, pieceCount: 3, depth: 0, ...over });
const base: PrintablePlanogramProps = { storeName: "Downtown", zoneName: "Denim", scope, source: { kind: "published", version: 4, publishedAt: "2026-11-28T20:00:00Z" }, dueDate: "2026-12-12", adjustmentAt: null, entries: [entry({}), entry({ faceId: "f2", productName: "Tee", productId: "t", row: 1 })], looks: {}, options: { key: true }, timeZone: "UTC" };

describe("PrintablePlanogram header", () => {
  it("says version and publish date for the floor, with due date and Quick Adjust", () => {
    render(<PrintablePlanogram {...base} adjustmentAt="2026-11-30T10:00:00Z" />);
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Downtown · Denim · Rack 2");
    const [lines] = document.querySelectorAll("[data-print-lines]");
    expect(lines).toHaveTextContent("Version 4 · published Nov 28 · Due Dec 12 · Includes Quick Adjust from Nov 30");
  });
  it("says past version, and never a Quick Adjust line", () => {
    render(<PrintablePlanogram {...base} source={{ kind: "past", version: 2 }} adjustmentAt="2026-11-30T10:00:00Z" dueDate={null} />);
    const [lines] = document.querySelectorAll("[data-print-lines]");
    expect(lines).toHaveTextContent(/^Version 2 · past version$/);
  });
  it("says draft", () => {
    render(<PrintablePlanogram {...base} source={{ kind: "draft" }} />);
    expect(document.querySelector("[data-print-lines]")).toHaveTextContent("Draft · not on the floor yet");
  });
});

describe("PrintablePlanogram faces and key", () => {
  it("starts each face after the first on a new page, and the first never", () => {
    render(<PrintablePlanogram {...base} />);
    const faces = document.querySelectorAll("[data-print-face]");
    expect(faces).toHaveLength(2);
    expect(document.querySelectorAll("[data-print-break]")).toHaveLength(1);
    expect(faces[0]).not.toHaveAttribute("data-print-break");
    render(<PrintablePlanogram {...base} first={false} />);
    expect(document.querySelectorAll("[data-print-break]")).toHaveLength(1 + 2);
  });
  it("lists one key row per placement on its face, marking Quick Adjust and sold out", () => {
    const e = entry({ productId: "x", productName: "Slim Pant" });
    render(<PrintablePlanogram {...base} entries={[e]} replaced={[spotKey(e)]} marks looks={{ x: { imageKey: null, categoryName: "Pants", status: "sold_out" } }} />);
    const table = screen.getAllByRole("table", { name: /product key/ })[0];
    const rows = within(table).getAllByRole("row").filter((r) => r.hasAttribute("data-key-row"));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toHaveTextContent("Slim Pant (Quick Adjust) · Sold out");
    expect(rows[0]).toHaveTextContent("Folded");
    expect(within(table).getAllByRole("columnheader").map((c) => c.textContent)).toEqual(["Cell", "Product", "Style / colorway", "Presentation", "Pieces"]);
  });
  it("leaves the key out when it is off", () => {
    render(<PrintablePlanogram {...base} options={{ key: false }} />);
    expect(document.querySelector("[data-print-key]")).toBeNull();
  });
  it("draws a table set as one block with one key", () => {
    const upper = { ...front, faceId: "u", fixtureType: "table" as const, side: "top" as const, label: "Upper" };
    const lower = { ...upper, faceId: "l", setSide: "front" as const, label: "Front table" };
    render(<PrintablePlanogram {...base} scope={{ fixtureId: "fx", fixtureName: "Set", isSet: true, faces: [upper, lower] }} entries={[entry({ faceId: "u" }), entry({ faceId: "l", productName: "Low" })]} />);
    expect(document.querySelectorAll("[data-print-face]")).toHaveLength(1);
    expect(document.querySelectorAll("[data-key-row]")).toHaveLength(2);
  });
});
