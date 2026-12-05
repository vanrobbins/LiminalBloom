import { describe, expect, it } from "vitest";

import { applyChanges } from "./apply";
import { diff } from "./diff";
import { block, person, sampleDay } from "./testing";

const day = () => sampleDay({ blocks: [block("k1", "t1", ["a"])], links: [{ blockId: "k1", taskId: "task1" }] });

describe("applyChanges", () => {
  it("is the inverse of diff", () => {
    const base = day();
    const next = { ...base, priorities: "Set FOS", people: base.people.slice(1), blocks: [] };
    expect(applyChanges(base, diff(base, next))).toEqual({ ...next, links: [] });
  });

  it("drops the links of a deleted block, as the cascade does", () => {
    const base = day();
    const out = applyChanges(base, { slots: { upserts: [], deletes: [] }, people: { upserts: [], deletes: [] }, blocks: { upserts: [], deletes: ["k1"] }, links: { adds: [], removes: [] } });
    expect(out.links).toEqual([]);
  });

  it("keeps an existing person's member link and linked name, whatever the request says", () => {
    const base = sampleDay({ people: [person("a", "Ann", { userId: "u1" }), person("b", "Bo")] });
    const edit = { ...base.people[0], name: "Hacked", userId: "u2" };
    const edit2 = { ...base.people[1], name: "Bobby", userId: "u3" };
    const out = applyChanges(base, { slots: { upserts: [], deletes: [] }, people: { upserts: [edit, edit2], deletes: [] }, blocks: { upserts: [], deletes: [] }, links: { adds: [], removes: [] } });
    expect(out.people.map((p) => [p.name, p.userId])).toEqual([["Ann", "u1"], ["Bobby", null]]);
  });

  it("names a new linked person from the member", () => {
    const base = sampleDay();
    const added = person("n", "typed by browser", { userId: "u9", position: 3 });
    const out = applyChanges(base, { slots: { upserts: [], deletes: [] }, people: { upserts: [added], deletes: [] }, blocks: { upserts: [], deletes: [] }, links: { adds: [], removes: [] } }, new Map([["u9", "Real Name"]]));
    expect(out.people.at(-1)?.name).toBe("Real Name");
  });
});
