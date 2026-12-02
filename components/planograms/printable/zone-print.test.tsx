import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { PlanogramScope } from "@/lib/planograms/types";

import { ZonePrint } from "./zone-print";

const face = { faceId: "f", fixtureId: "a", fixtureName: "Wall", fixtureType: "wall_bay" as const, side: "front" as const, setSide: null, label: "Front", columns: 8, rows: 3 };
const plan = (id: string) => ({ storeName: "Downtown", zoneName: "Denim", scope: { fixtureId: id, fixtureName: `Fixture ${id}`, isSet: false, faces: [{ ...face, fixtureId: id }] } as PlanogramScope, source: { kind: "past" as const, version: 1 }, dueDate: null, adjustmentAt: null, entries: [], looks: {}, options: { key: true }, timeZone: "UTC" });

describe("ZonePrint", () => {
  it("says so when nothing in the zone is published", () => {
    render(<ZonePrint zoneName="Denim" planograms={[]} total={0} unpublished={[]} />);
    expect(screen.getByText("Nothing in Denim is published yet.")).toBeInTheDocument();
  });
  it("lists the unpublished ones, and starts every planogram after the first on a new page", () => {
    render(<ZonePrint zoneName="Denim" planograms={[plan("a"), plan("b")]} total={2} unpublished={["Back table", "Window rack"]} />);
    expect(screen.getByText("Not published yet: Back table, Window rack")).toBeInTheDocument();
    expect(screen.queryByText(/Nothing in/)).toBeNull();
    expect(document.querySelectorAll("[data-print-face]")).toHaveLength(2);
    expect(document.querySelectorAll("[data-print-break]")).toHaveLength(1);
  });
  it("says when the cap cut the list", () => {
    render(<ZonePrint zoneName="Denim" planograms={[plan("a")]} total={31} unpublished={[]} />);
    expect(screen.getByText("Showing the first 1 of 31 planograms.")).toBeInTheDocument();
  });
});
