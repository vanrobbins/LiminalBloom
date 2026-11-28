import { describe, expect, it } from "vitest";

import { fixture, store } from "@/lib/layout/test-layouts";

import { groupFixtures } from "./layout-groups";

describe("groupFixtures", () => {
  const rack = (id: string, runIndex: number) => fixture({ id, type: "frame_rack", name: null, runId: "run", runIndex });
  const layout = { ...store(), fixtures: [rack("b", 1), rack("a", 0)], frameRuns: [{ id: "run", name: "Back wall run", startIndex: 0, version: 1 }] };

  it("titles a run by its own name and keeps its racks in run order", () => {
    const { runs } = groupFixtures(layout, layout.fixtures);
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({ title: "Back wall run", ids: ["a", "b"] });
    expect(runs[0].racks.map((f) => f.id)).toEqual(["a", "b"]);
  });
});
