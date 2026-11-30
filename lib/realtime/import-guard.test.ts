import { describe, expect, it } from "vitest";

import { sourceFiles } from "@/app/server-actions-scan";

// Spec 0.7.2b 2.4: lib/realtime/ is the only place that may import @liveblocks/*, so a later move
// to another provider rewrites client.ts and server.ts and nothing else. Scans every non-test
// source file under app/, lib/ and components/ (the roots sourceFiles reads) for the package name,
// in an import, a re-export or a dynamic import alike.

const LIVEBLOCKS = /["'`]@liveblocks\//;

describe("Liveblocks stays behind lib/realtime", () => {
  const files = sourceFiles();

  it("scans real files, so it cannot pass by looking at nothing", () => {
    expect(files.some(({ file }) => file === "lib/realtime/client.ts")).toBe(true);
    expect(files.length).toBeGreaterThan(100);
  });

  it("no file outside lib/realtime/ names an @liveblocks package", () => {
    const offenders = files.filter(({ file, source }) => !file.startsWith("lib/realtime/") && LIVEBLOCKS.test(source.text)).map(({ file }) => file);
    expect(offenders).toEqual([]);
  });
});
