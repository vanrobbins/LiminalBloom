import { describe, expect, it } from "vitest";

import { sourceFiles } from "@/app/server-actions-scan";

// Spec 0.7.2b 2.4 (realtime-cloudflare 2.4): lib/realtime/ is the only place that may import the
// realtime provider (y-partyserver), so a later move to another server rewrites client.ts and
// server.ts and nothing else. Scans every non-test source file under app/, lib/ and components/
// (the roots sourceFiles reads) for the package name, in an import, a re-export or a dynamic import
// alike. Liveblocks is gone for good, so no file may name it either.

const PROVIDER = /["'`](y-partyserver|partyserver)(\/|["'`])/;
const LIVEBLOCKS = /["'`]@liveblocks\//;

describe("the realtime provider stays behind lib/realtime", () => {
  const files = sourceFiles();

  it("scans real files, so it cannot pass by looking at nothing", () => {
    expect(files.some(({ file }) => file === "lib/realtime/client.ts")).toBe(true);
    expect(files.length).toBeGreaterThan(100);
  });

  it("no file outside lib/realtime/ names the provider package", () => {
    const offenders = files.filter(({ file, source }) => !file.startsWith("lib/realtime/") && PROVIDER.test(source.text)).map(({ file }) => file);
    expect(offenders).toEqual([]);
  });

  it("the guard sees client.ts's own import, so the pattern is right", () => {
    expect(files.filter(({ source }) => PROVIDER.test(source.text)).map(({ file }) => file)).toEqual(["lib/realtime/client.ts"]);
  });

  it("no file names an @liveblocks package", () => {
    expect(files.filter(({ source }) => LIVEBLOCKS.test(source.text)).map(({ file }) => file)).toEqual([]);
  });
});
