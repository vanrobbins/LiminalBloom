// The JSON the Electron schedule app saves (0.8.4 spec §7.4, E20 finding 7): one file is one day. Read leniently
// (extra keys allowed) and into plain values; nothing here is trusted as an id or kept as one by the fold.

import { z } from "zod";

export const MAX_FILES = 40;
export const MAX_FILE_BYTES = 256 * 1024;
export const MAX_TOTAL_BYTES = 2 * 1024 * 1024;
export const NOT_FROM_APP = "This file isn't from the schedule app.";

const key = z.union([z.string(), z.number()]).transform(String);
const text = z.string().nullish();

const cell = z
  .looseObject({
    label: text,
    // Older files: `text` was the label and `color` the colour; the colour is ignored.
    text,
    cat: key.nullish(),
    span: z.number().optional(),
    note: text,
  })
  .nullable();

const electronFile = z
  .looseObject({
    week: z.string().nullish(),
    priorities: z.unknown().optional(),
    vmLeaderId: key.nullish(),
    categories: z.array(z.looseObject({ id: key, label: z.string().nullish(), hue: z.number().nullish() })).default([]),
    slots: z.array(z.looseObject({ id: key, start: z.string().nullish(), end: z.string().nullish(), note: text })),
    employees: z.array(z.looseObject({ id: key, name: z.string().nullish(), role: text, startSlotId: key.nullish() })),
    cells: z.record(z.string(), z.record(z.string(), cell)).optional(),
    groupCells: z.record(z.string(), cell).default({}),
  })
  // A template (no cells, no week) is not a schedule.
  .refine((f) => f.cells !== undefined || (typeof f.week === "string" && f.week !== ""));

export type ElectronCell = { label: string; cat: string | null; span: number; note: string };
export type ElectronFile = {
  week: string | null;
  priorities: string | null;
  vmLeaderId: string | null;
  categories: { id: string; label: string; hue: number | null }[];
  slots: { id: string; start: string | null; end: string | null }[];
  employees: { id: string; name: string; role: string; startSlotId: string | null }[];
  cells: Record<string, Record<string, ElectronCell>>;
  groupCells: Record<string, ElectronCell>;
  /** Parts of the file the schedule app has no place for (notes bands, a leader, a line that can't be kept). */
  dropped: number;
};

function readCell(raw: z.infer<typeof cell>): ElectronCell | null {
  if (!raw) return null;
  const label = (raw.label ?? raw.text ?? "").trim();
  if (label === "") return null;
  const span = typeof raw.span === "number" && Number.isFinite(raw.span) ? Math.max(1, Math.floor(raw.span)) : 1;
  return { label, cat: raw.cat ?? null, span, note: (raw.note ?? "").trim() };
}

function readLine(value: unknown): string | null {
  const parts = typeof value === "string" ? [value] : Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];
  const line = parts.map((p) => p.trim()).filter(Boolean).join("; ");
  return line === "" ? null : line;
}

/** Parses one file's text. */
export function parseElectron(source: string): { ok: true; file: ElectronFile } | { ok: false; error: string } {
  let json: unknown;
  try {
    json = JSON.parse(source);
  } catch {
    return { ok: false, error: NOT_FROM_APP };
  }
  const parsed = electronFile.safeParse(json);
  if (!parsed.success) return { ok: false, error: NOT_FROM_APP };
  const f = parsed.data;
  const cells: ElectronFile["cells"] = {};
  for (const [who, row] of Object.entries(f.cells ?? {})) {
    cells[who] = Object.fromEntries(Object.entries(row).flatMap(([slot, c]) => { const r = readCell(c); return r ? [[slot, r] as const] : []; }));
  }
  const groupCells = Object.fromEntries(Object.entries(f.groupCells).flatMap(([slot, c]) => { const r = readCell(c); return r ? [[slot, r] as const] : []; }));
  const line = readLine(f.priorities);
  const week = typeof f.week === "string" && /^\d{4}-\d{2}-\d{2}$/.test(f.week) ? f.week : null;
  return {
    ok: true,
    file: {
      week,
      priorities: line,
      vmLeaderId: f.vmLeaderId ?? null,
      categories: f.categories.map((c) => ({ id: c.id, label: (c.label ?? "").trim(), hue: typeof c.hue === "number" ? Math.round(((c.hue % 360) + 360) % 360) : null })),
      slots: f.slots.map((s) => ({ id: s.id, start: s.start ?? null, end: s.end ?? null })),
      employees: f.employees.map((e) => ({ id: e.id, name: (e.name ?? "").trim(), role: (e.role ?? "").trim(), startSlotId: e.startSlotId ?? null })),
      cells,
      groupCells,
      dropped: f.slots.filter((s) => (s.note ?? "").trim() !== "").length + (typeof f.priorities === "string" && f.priorities.trim() !== "" && line === null ? 1 : 0),
    },
  };
}
