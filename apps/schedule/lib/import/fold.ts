// One Electron file -> one schedule day (0.8.4 spec §7.4). Pure. Every id is new: nothing from the file is kept as an
// id. The result runs through the package's `validate`; a day that breaks a rule is refused with the first issue named.

import { MAX_BLOCKS, MAX_PRIORITIES } from "@liminal-bloom/scheduler/limits";
import type { Block, Day, Person, Slot } from "@liminal-bloom/scheduler/model";
import { formatRange } from "@liminal-bloom/scheduler/time";
import { validate } from "@liminal-bloom/scheduler/validate";

import type { ElectronCell, ElectronFile } from "./electron";

export type FoldStats = { times: number; people: number; blocks: number; openColumns: number; dropped: number; uncoloured: number };
export type Folded = { ok: true; day: Day; stats: FoldStats } | { ok: false; error: string };

const uid = () => globalThis.crypto.randomUUID();

function minutes(value: string | null): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(value ?? "");
  if (!m) return null;
  const total = Number(m[1]) * 60 + Number(m[2]);
  return Number(m[2]) < 60 && total <= 1440 ? total : null;
}

const sameCell = (a: ElectronCell) => JSON.stringify([a.label, a.cat, a.span, a.note]);

/** `colours`: lower-case category label -> plan colour id (labels without a place are left out and the block goes uncoloured). */
export function fold(file: ElectronFile, colours: ReadonlyMap<string, string>): Folded {
  // Columns in the file's order; a column without both times is OPEN.
  const columns = file.slots.map((s) => {
    const startsAt = minutes(s.start);
    const endsAt = minutes(s.end);
    return { fileId: s.id, slot: startsAt !== null && endsAt !== null ? ({ id: uid(), startsAt, endsAt } satisfies Slot) : null };
  });
  const slots = columns.flatMap((c) => (c.slot ? [c.slot] : []));
  if (slots.some((s, i) => i > 0 && s.startsAt < slots[i - 1].startsAt)) return { ok: false, error: "The times are out of order." };
  const columnOf = new Map(columns.map((c, i) => [c.fileId, i]));

  // People: the leader first, then who arrives earlier, then by name.
  const arrival = (id: string | null) => (id !== null && columnOf.has(id) ? (columnOf.get(id) as number) : Number.MAX_SAFE_INTEGER);
  const sorted = file.employees
    .map((e) => ({ e, person: { id: uid(), name: e.name, roleLabel: e.role === "" ? null : e.role, userId: null, arrivesAt: columns[arrival(e.startSlotId)]?.slot?.startsAt ?? null, position: 0 } satisfies Person }))
    .sort((a, b) => Number(b.e.id === file.vmLeaderId) - Number(a.e.id === file.vmLeaderId) || arrival(a.e.startSlotId) - arrival(b.e.startSlotId) || a.e.name.localeCompare(b.e.name));
  sorted.forEach((p, i) => (p.person.position = i));

  const labels = new Map(file.categories.map((c) => [c.id, c.label.toLowerCase()]));
  let uncoloured = 0;
  const colourOf = (cat: string | null): string | null => {
    if (cat === null) return null;
    if (!labels.has(cat)) { uncoloured++; return null; }
    const id = colours.get(labels.get(cat) as string) ?? null;
    if (id === null) uncoloured++;
    return id;
  };

  // How far a cell reaches: its span in columns, cut short at the next OPEN column.
  const reach = (from: number, span: number): number => {
    let n = 0;
    while (n < span && columns[from + n]?.slot) n++;
    return n;
  };

  const blocks: Block[] = [];
  const add = (start: Slot, cell: ElectronCell, from: number, who: string[] | "all") =>
    blocks.push({ id: uid(), startSlotId: start.id, span: reach(from, cell.span), label: cell.label, note: cell.note === "" ? null : cell.note, categoryId: colourOf(cell.cat), wholeTeam: who === "all", personIds: who === "all" ? [] : who });
  columns.forEach((col, from) => {
    if (!col.slot) return;
    const group = file.groupCells[col.fileId];
    if (group) add(col.slot, group, from, "all");
    // Neighbouring rows with the same cell are one block; the same cell past a gap starts another.
    let run: { cell: ElectronCell; ids: string[] } | null = null;
    const close = () => run && add(col.slot as Slot, run.cell, from, run.ids);
    for (const { e, person } of sorted) {
      const cell = file.cells[e.id]?.[col.fileId] ?? null;
      if (cell && run && sameCell(cell) === sameCell(run.cell)) run.ids.push(person.id);
      else {
        close();
        run = cell ? { cell, ids: [person.id] } : null;
      }
    }
    close();
  });

  if (blocks.length > MAX_BLOCKS) return { ok: false, error: `This file makes more than ${MAX_BLOCKS} blocks.` };

  // Cells the day has no place for: in an OPEN column, or on an id the file never listed.
  const people = new Set(file.employees.map((e) => e.id));
  const placed = new Set(columns.flatMap((c) => (c.slot ? [c.fileId] : [])));
  const total = Object.keys(file.groupCells).length + Object.values(file.cells).reduce((n, row) => n + Object.keys(row).length, 0);
  const kept = Object.keys(file.groupCells).filter((k) => placed.has(k)).length
    + Object.entries(file.cells).reduce((n, [who, row]) => n + (people.has(who) ? Object.keys(row).filter((k) => placed.has(k)).length : 0), 0);

  const priorities = file.priorities !== null && file.priorities.length > MAX_PRIORITIES ? null : file.priorities;
  const day: Day = { id: "", day: "", version: 0, priorities, slots, people: sorted.map((p) => p.person), blocks, links: [] };
  const issue = validate(day)[0];
  if (issue) {
    const slot = issue.slotId ? slots.find((s) => s.id === issue.slotId) : undefined;
    return { ok: false, error: slot ? `${issue.message} (${formatRange(slot.startsAt, slot.endsAt)})` : issue.message };
  }
  const openColumns = columns.length - slots.length;
  const dropped = file.dropped + (total - kept) + (priorities !== file.priorities ? 1 : 0);
  return { ok: true, day, stats: { times: slots.length, people: day.people.length, blocks: blocks.length, openColumns, dropped, uncoloured } };
}
