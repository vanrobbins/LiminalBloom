import { readdirSync, readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

// 0.7.9.5 D4 (Van, 12-02): an edit icon names its level, so the same glyph never means two things.
// Pencil is the tile's own edit (a tap on a tile's corner); every other edit uses its level's icon
// (PenLine rename, SquarePen record, PencilRuler zone or store layout, LayoutPanelTop planogram,
// PenTool outline). Overflow menus use Ellipsis, never MoreHorizontal.
// Adding a Pencil import means adding its file here on purpose, with its reason.

const SCANNED_ROOTS = ["app", "components", "packages"];

/** Files that may import lucide's Pencil, each with the reason it is the right level. */
const PENCIL_ALLOWED: Record<string, string> = {
  "components/planograms/tile-corners.tsx": "a tile's own edit (the corner Pencil, tapped on a tile): the one level Pencil names",
};

/** Icons that must not be imported from lucide-react anywhere in the scanned roots. */
const BANNED = new Set(["MoreHorizontal"]);

const lucideNames = (source: string) =>
  [...source.matchAll(/import\s*(?:type\s*)?\{([^}]*)\}\s*from\s*["']lucide-react["']/g)].flatMap(([, block]) =>
    block
      .split(",")
      .map((part) => part.trim().replace(/^type\s+/, "").split(/\s+as\s+/)[0])
      .filter(Boolean),
  );

const walk = (dir: string): string[] =>
  readdirSync(dir, { recursive: true, encoding: "utf8" })
    .map((file) => `${dir}/${file.replaceAll("\\", "/")}`)
    .filter((file) => /\.[cm]?[jt]sx?$/.test(file) && !file.includes(".test.") && !file.endsWith(".d.ts") && !file.includes("node_modules"));

const sources = SCANNED_ROOTS.flatMap(walk).map((file) => ({ file, names: lucideNames(readFileSync(file, "utf8")) }));

describe("edit icons follow their level (0.7.9.5 D4)", () => {
  it("finds the lucide imports, so the scan cannot pass by looking at nothing", () => {
    expect(sources.some(({ names }) => names.includes("Ellipsis"))).toBe(true);
  });

  it("lucide Pencil is imported only where it is allowed, with a reason", () => {
    const users = sources.filter(({ names }) => names.includes("Pencil")).map(({ file }) => file);
    expect(users.filter((file) => !(file in PENCIL_ALLOWED))).toEqual([]);
    for (const reason of Object.values(PENCIL_ALLOWED)) expect(reason.length).toBeGreaterThan(10);
  });

  it("every Pencil allow-list entry still imports Pencil (no stale entries)", () => {
    for (const file of Object.keys(PENCIL_ALLOWED)) {
      expect(sources.find((s) => s.file === file)?.names, file).toContain("Pencil");
    }
  });

  it("MoreHorizontal is imported nowhere; overflow menus use Ellipsis", () => {
    const offenders = sources.flatMap(({ file, names }) => names.filter((n) => BANNED.has(n)).map((n) => `${file}: ${n}`));
    expect(offenders).toEqual([]);
  });
});
