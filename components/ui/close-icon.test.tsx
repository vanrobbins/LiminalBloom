import { describe, expect, it } from "vitest";

import { sourceFiles } from "@/app/server-actions-scan";

// One close X (0.7.9.5 D3): the lucide X icon is imported only by the close button (packages/ui/src/close-button.tsx).
// An action that is not a close (cancel, decline, remove) takes its own icon. Files here may keep X
// for another reason; adding one means arguing for it.
const ALLOWED: Record<string, string> = {
  "packages/ui/src/close-button.tsx": "the one close X (moved to the ui package in 0.8.0; components/ui/close-button.tsx re-exports it)",
  "components/planograms/tile-status.tsx": "a status mark on a tile, not a button",
  "lib/product-status.ts": "the Sold out status mark (an icon beside a label, not a button)",
};

/** True when `source` imports the lucide `X` icon (by name, with or without an alias). */
const importsX = (source: string) =>
  [...source.matchAll(/import\s*\{([^}]*)\}\s*from\s*["']lucide-react["']/g)].some((m) =>
    m[1].split(",").some((name) => name.trim().split(/\s+as\s+/)[0] === "X"),
  );

describe("the lucide X icon is the close button's alone", () => {
  it("sees an import of X, aliased or among others", () => {
    expect(importsX('import { X } from "lucide-react";')).toBe(true);
    expect(importsX('import { Check, X as Cross } from "lucide-react";')).toBe(true);
    expect(importsX('import { Check, XCircle } from "lucide-react";')).toBe(false);
  });

  it("no other file imports it", () => {
    const files = sourceFiles();
    const users = files.filter(({ source }) => importsX(source.text)).map(({ file }) => file);
    expect(users.filter((file) => !(file in ALLOWED))).toEqual([]);
    for (const file of Object.keys(ALLOWED)) expect(users, file).toContain(file);
  });
});
