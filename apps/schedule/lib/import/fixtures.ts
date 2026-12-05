// Synthetic Electron files for tests and e2e: invented names, invented labels, nothing from a real schedule.
// `fixtures.test.ts` checks the names stay inside the invented list.

export const INVENTED_NAMES = ["Avery", "Blake", "Casey", "Devon", "Emery", "Finley"] as const;

type Cell = { label: string; cat: string | null; span: number; note: string };
const cell = (label: string, cat: string | null = null, span = 1, note = ""): Cell => ({ label, cat, span, note });

/** A day with 4 columns (the 2nd OPEN), a run of two neighbours and a split third, a long span, a group cell and an arrival. */
export function sampleDay(overrides: Record<string, unknown> = {}) {
  return {
    id: "file-id-1", createdAt: 1, name: "Sample", weekNumber: 12, week: "2026-03-02", priorities: "Spring wall", openingLeader: "e2", vmLeaderId: "e2",
    branding: "x", accentHue: 200, legendVisible: true, catLabelsVisible: true,
    categories: [{ id: "c1", label: "Refold", hue: 30 }, { id: "c2", label: "Set", hue: 150 }],
    slots: [
      { id: "s1", start: "09:00", end: "10:00", note: "Doors" },
      { id: "s2", start: null, end: null },
      { id: "s3", start: "10:00", end: "11:00" },
      { id: "s4", start: "11:00", end: "12:00" },
    ],
    employees: [
      { id: "e1", name: "Blake", role: "Lead", startSlotId: "s3" },
      { id: "e2", name: "Avery", role: "Lead", startSlotId: "s1" },
      { id: "e3", name: "Casey", role: "", startSlotId: "s1" },
      { id: "e4", name: "Devon", role: "", startSlotId: null },
    ],
    cells: {
      e2: { s1: cell("Refold wall", "c1", 3, "front") },
      e3: { s1: cell("Refold wall", "c1", 3, "front") },
      e1: { s3: cell("Walk") },
      e4: { s1: cell("Refold wall", "c1", 3, "front") },
    },
    groupCells: { s4: cell("Huddle", "c2") },
    ...overrides,
  };
}

/** The file shapes the e2e needs: two days, no clash. */
export const e2eFiles = () => [
  { name: "day-a.json", body: JSON.stringify(sampleDay({ week: "2031-03-03" })) },
  { name: "day-b.json", body: JSON.stringify(sampleDay({ week: "2031-03-04", priorities: "Autumn wall" })) },
];
