// A run's name sits above its feet ruler, not on it: the ruler's numbers are one text-xs line
// (1rem) above the block edge, so the name's lift must clear that line at any width.

import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { combinedBlocks, singleBlock } from "@/lib/planograms/set-grid";
import type { PlanogramFace } from "@/lib/planograms/types";

import { BlockView } from "./block-view";
import { DragGuides } from "./drag-guides";
import { PlanogramGrid } from "./planogram-grid";

const rack = (faceId: string, rows: number): PlanogramFace => ({ faceId, fixtureId: faceId, fixtureName: "Rack", fixtureType: "wall_bay", side: "front", setSide: null, label: `Bay ${faceId}`, columns: 12, rows, fixtureHeight: 84 });
const run = () => combinedBlocks({ isRun: true, faces: [rack("a", 4), rack("b", 5)] });

describe("run labels sit above the ruler", () => {
  it("lifts a labelled block's name past the ruler row", () => {
    render(<BlockView block={run().blocks[0]} labelled />);
    const label = document.querySelector<HTMLElement>("[data-run-label]")!;
    expect(label.className).not.toContain("-translate-y-full");
    const lift = /-translate-y-\[calc\(100%\+([\d.]+)rem\)\]/.exec(label.className);
    expect(lift).not.toBeNull();
    // The ruler's line is 1rem; the name clears it.
    expect(Number(lift![1])).toBeGreaterThanOrEqual(1);
  });

  it("keeps the ruler marks on the edge row, under the lifted name", () => {
    const { container } = render(<DragGuides layout={run()} dragging={false} />);
    const marks = [...container.querySelectorAll<HTMLElement>("span.text-xs")];
    expect(marks.length).toBeGreaterThan(0);
    marks.forEach((m) => expect(m.className).toContain("-translate-y-full"));
  });

  it("leaves a single face unlabelled", () => {
    const { container } = render(<BlockView block={singleBlock(rack("w", 3)).blocks[0]} labelled={false} />);
    expect(container.querySelector("[data-run-label]")).toBeNull();
  });

  it("reserves extra grid top room for a run's labels, not for a single face", () => {
    vi.restoreAllMocks();
    const { unmount } = render(<PlanogramGrid layout={run()} items={[]} label="R" onSelect={vi.fn()} />);
    expect(document.querySelector<HTMLElement>("[data-block]")!.parentElement!.style.top).toBe("2.75rem");
    unmount();
    render(<PlanogramGrid layout={singleBlock(rack("w", 3))} items={[]} label="W" onSelect={vi.fn()} />);
    expect(document.querySelector<HTMLElement>("[data-block]")!.parentElement!.style.top).toBe("1.5rem");
  });
});
