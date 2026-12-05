import { describe, expect, it } from "vitest";

import { planColours, wantedColours } from "./colours";
import { parseElectron } from "./electron";
import { sampleDay } from "./fixtures";
import { fold } from "./fold";

function run(overrides: Record<string, unknown> = {}, colours = new Map([["refold", "colour-refold"], ["set", "colour-set"]])) {
  const parsed = parseElectron(JSON.stringify(sampleDay(overrides)));
  if (!parsed.ok) throw new Error(parsed.error);
  return fold(parsed.file, colours);
}
const ok = (r: ReturnType<typeof run>) => {
  if (!r.ok) throw new Error(r.error);
  return r;
};

describe("fold", () => {
  const folded = ok(run());
  const day = folded.day;
  const name = (id: string) => day.people.find((p) => p.id === id)?.name;

  it("skips the OPEN column and counts it, with the dropped note band", () => {
    expect(day.slots.map((s) => [s.startsAt, s.endsAt])).toEqual([[540, 600], [600, 660], [660, 720]]);
    expect(folded.stats).toMatchObject({ times: 3, openColumns: 1, dropped: 1, people: 4 });
  });

  it("orders people leader first, then arrival, then name, and sets arrival from the start slot", () => {
    expect(day.people.map((p) => p.name)).toEqual(["Avery", "Casey", "Blake", "Devon"]);
    expect(day.people.map((p) => p.arrivesAt)).toEqual([540, 540, 600, null]);
    expect(day.people[0].roleLabel).toBe("Lead");
    expect(day.people[1].roleLabel).toBeNull();
  });

  it("folds neighbouring rows with the same cell into one block and splits a run at a gap", () => {
    const refold = day.blocks.filter((b) => b.label === "Refold wall");
    const names = refold.map((b) => b.personIds.map(name).sort());
    // Avery + Casey are neighbours at 9:00; Blake (no 9:00 cell) sits between them and Devon, whose identical cell starts another block.
    expect(names).toEqual([["Avery", "Casey"], ["Devon"]]);
    expect(refold[0]).toMatchObject({ note: "front" });
  });

  it("makes a group cell a whole-team block", () => {
    const huddle = day.blocks.find((b) => b.label === "Huddle");
    expect(huddle).toMatchObject({ wholeTeam: true, personIds: [], categoryId: "colour-set" });
  });

  it("maps the category to the plan colour by label and cuts a span short at an OPEN column", () => {
    expect(day.blocks.find((b) => b.label === "Refold wall")?.categoryId).toBe("colour-refold");
    expect(day.blocks.find((b) => b.label === "Refold wall")?.span).toBe(1); // asked for 3 columns at 9:00; the 2nd column is OPEN
    expect(day.blocks.find((b) => b.label === "Walk")).toMatchObject({ span: 1, categoryId: null });
  });

  it("counts a block whose colour has no place as uncoloured, and keeps no id from the file", () => {
    const r = ok(run({}, new Map()));
    expect(r.stats.uncoloured).toBeGreaterThan(0);
    const ids = [...day.slots.map((s) => s.id), ...day.people.map((p) => p.id), ...day.blocks.map((b) => b.id)];
    expect(ids.every((id) => /^[0-9a-f-]{36}$/.test(id))).toBe(true);
  });

  it("names the first issue of a day that breaks a rule, and does not import it", () => {
    const bad = run({ slots: [{ id: "s1", start: "09:00", end: "10:02" }, { id: "s2", start: "10:02", end: "11:00" }], cells: {}, groupCells: {} });
    expect(bad).toEqual({ ok: false, error: expect.stringContaining("5-minute") });
    const overlap = run({ slots: [{ id: "s1", start: "09:00", end: "10:30" }, { id: "s2", start: "10:00", end: "11:00" }], cells: {}, groupCells: {} });
    expect(overlap).toEqual({ ok: false, error: expect.stringContaining("overlap") });
    expect(run({ slots: [{ id: "s1", start: "10:00", end: "11:00" }, { id: "s2", start: "09:00", end: "10:00" }] })).toEqual({ ok: false, error: "The times are out of order." });
  });

  it("refuses an arrival after a named block starts", () => {
    const r = run({ employees: [{ id: "e1", name: "Blake", role: "", startSlotId: "s3" }], cells: { e1: { s1: { label: "Early", span: 1 } } }, groupCells: {}, vmLeaderId: null });
    expect(r).toEqual({ ok: false, error: expect.stringContaining("arrives at 10:00 AM") });
  });

  it("drops a priorities line that is too long, and counts it", () => {
    const r = ok(run({ priorities: "x".repeat(201) }));
    expect(r.day.priorities).toBeNull();
    expect(r.stats.dropped).toBe(2);
  });
});

describe("hostile ids and caps", () => {
  const row = (label: string) => ({ label, span: 1 });
  it("treats slot and employee ids named like built-ins as plain ids", () => {
    const r = ok(run({
      slots: [{ id: "constructor", start: "09:00", end: "10:00" }, { id: "toString", start: "10:00", end: "11:00" }],
      employees: [{ id: "constructor", name: "Avery", role: "", startSlotId: "constructor" }, { id: "__proto__", name: "Blake", role: "", startSlotId: null }],
      cells: { constructor: { constructor: row("A") }, toString: { toString: row("B") } },
      groupCells: { toString: row("All") }, vmLeaderId: null,
    }));
    expect(r.day.blocks.map((b) => b.label).sort()).toEqual(["A", "All"]);
    expect(r.stats.dropped).toBeGreaterThanOrEqual(1);
  });

  it("refuses a file over the slot, people and block caps, and caps a span", () => {
    const many = (n: number, f: (i: number) => object) => Array.from({ length: n }, (_, i) => f(i));
    const slots = many(49, (i) => ({ id: `s${i}`, start: "09:00", end: "10:00" }));
    expect(parseElectron(JSON.stringify(sampleDay({ slots })))).toMatchObject({ ok: false });
    expect(parseElectron(JSON.stringify(sampleDay({ employees: many(101, (i) => ({ id: `e${i}`, name: `P${i}` })) })))).toMatchObject({ ok: false });
    const p = parseElectron(JSON.stringify(sampleDay({ cells: { e1: { s1: { label: "x", span: 1e9 } } } })));
    expect(p.ok && p.file.cells.e1.s1.span).toBe(48);
    const wide = many(48, (i) => ({ id: `t${i}`, start: `${String(Math.floor(i / 2)).padStart(2, "0")}:${i % 2 ? "30" : "00"}`, end: `${String(Math.floor((i + 1) / 2)).padStart(2, "0")}:${(i + 1) % 2 ? "30" : "00"}` }));
    const people = many(9, (i) => ({ id: `p${i}`, name: `P${i}` }));
    const cells = Object.fromEntries(people.map((x, pi) => [(x as { id: string }).id, Object.fromEntries(wide.map((w, si) => [(w as { id: string }).id, row(`L${pi}-${si}`)]))]));
    const big = run({ slots: wide, employees: people, cells, groupCells: {}, vmLeaderId: null });
    expect(big).toEqual({ ok: false, error: expect.stringContaining("more than 400 blocks") });
  });

  it("counts a cell for an unknown id and an unknown category", () => {
    const r = ok(run({ cells: { ghost: { s1: row("Lost") }, e1: { s3: { label: "Odd", cat: "nope", span: 1 } } }, groupCells: {} }));
    expect(r.stats.dropped).toBe(2);
    expect(r.stats.uncoloured).toBe(1);
  });
});

describe("planColours", () => {
  const files = [parseElectron(JSON.stringify(sampleDay()))].flatMap((p) => (p.ok ? [p.file] : []));

  it("matches by label ignoring case, adds the rest with the file's hue, and caps at 24 and 30 characters", () => {
    const { ids, adds } = planColours([{ id: "have", name: "refold" }], wantedColours(files));
    expect(ids.get("refold")).toBe("have");
    expect(adds).toEqual([expect.objectContaining({ name: "Set", hue: 150, position: 1 })]);
    const full = Array.from({ length: 24 }, (_, i) => ({ id: `c${i}`, name: `N${i}` }));
    expect(planColours(full, [{ label: "Extra", hue: 1 }]).adds).toEqual([]);
    expect(planColours([], [{ label: "x".repeat(31), hue: 1 }]).adds).toEqual([]);
  });
});
