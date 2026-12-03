// A sheet capped in `vh` ignores a phone's collapsing browser bar and runs under it; `dvh` follows it (0.7.9.5).

import { readdirSync, readFileSync } from "node:fs";

import { expect, it } from "vitest";

it("caps no component in components/ui or the store switcher with a plain vh", () => {
  const files = [
    ...readdirSync("components/ui").filter((f) => /\.tsx?$/.test(f) && !f.includes(".test.")).map((f) => `components/ui/${f}`),
    // The primitives moved to the ui package (0.8.0); the files above are now their shims.
    ...readdirSync("packages/ui/src").filter((f) => /\.tsx?$/.test(f) && !f.includes(".test.")).map((f) => `packages/ui/src/${f}`),
    "components/store-switcher.tsx",
  ];
  expect(files.filter((f) => /\d\s*vh\]/.test(readFileSync(f, "utf8")))).toEqual([]);
});
