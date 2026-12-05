// Which plan colour each Electron category becomes: matched by label, case-insensitive; new labels are added (a plan
// keeps 24, a name is up to 30 characters). The file already carries a 0–359 hue, so there is no colour conversion.

import { MAX_CATEGORIES, MAX_CATEGORY_NAME } from "@liminal-bloom/scheduler/limits";

import type { ElectronFile } from "./electron";

export type Wanted = { label: string; hue: number | null };
export type NewColour = { id: string; name: string; hue: number; position: number };

const DEFAULT_HUE = 210;

/** Labels the files use, first seen first. */
export function wantedColours(files: ElectronFile[]): Wanted[] {
  const seen = new Map<string, Wanted>();
  for (const file of files) {
    const used = new Set([...Object.values(file.cells).flatMap((row) => Object.values(row)), ...Object.values(file.groupCells)].map((c) => c.cat));
    for (const c of file.categories) if (used.has(c.id) && c.label !== "" && !seen.has(c.label.toLowerCase())) seen.set(c.label.toLowerCase(), { label: c.label, hue: c.hue });
  }
  return [...seen.values()];
}

/** Lower-case label -> colour id for the labels that have a place, and the colours to add for the rest. */
export function planColours(existing: { id: string; name: string }[], wanted: Wanted[]): { ids: Map<string, string>; adds: NewColour[] } {
  const ids = new Map(existing.map((c) => [c.name.trim().toLowerCase(), c.id]));
  const adds: NewColour[] = [];
  for (const w of wanted) {
    const key = w.label.toLowerCase();
    if (ids.has(key) || w.label.length > MAX_CATEGORY_NAME || existing.length + adds.length >= MAX_CATEGORIES) continue;
    const id = globalThis.crypto.randomUUID();
    adds.push({ id, name: w.label, hue: w.hue ?? DEFAULT_HUE, position: existing.length + adds.length });
    ids.set(key, id);
  }
  return { ids, adds };
}
