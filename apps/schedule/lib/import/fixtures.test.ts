import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { INVENTED_NAMES, e2eFiles, sampleDay } from "./fixtures";

describe("fixtures hold no real-looking data", () => {
  it("every person is an invented name, and no email, path or phone number appears", () => {
    const source = readFileSync(fileURLToPath(new URL("./fixtures.ts", import.meta.url)), "utf8");
    const all = [JSON.stringify(sampleDay()), ...e2eFiles().map((f) => f.body)].join("\n");
    for (const e of sampleDay().employees) expect(INVENTED_NAMES as readonly string[]).toContain(e.name);
    for (const text of [source, all]) {
      expect(text).not.toMatch(/@[a-z0-9-]+\.[a-z]/i);
      expect(text).not.toMatch(/AppData|E:\\\\|Roaming|schedule-maker/i);
      expect(text).not.toMatch(/\d{3}[-. ]\d{3}[-. ]\d{4}/);
    }
  });
});
