import { describe, expect, it } from "vitest";

import { PLANOGRAM_CAP, STORE_CAP } from "./links";
import { CAP_TEXT, PLANOGRAM_CAP_TEXTED, STORE_CAP_TEXTED } from "./words";

describe("share words", () => {
  it("quote the real caps", () => {
    expect(PLANOGRAM_CAP_TEXTED).toBe(PLANOGRAM_CAP);
    expect(STORE_CAP_TEXTED).toBe(STORE_CAP);
  });
  it("say what to do and never use the banned words", () => {
    expect(CAP_TEXT["planogram-cap"]).toBe("This planogram has 5 public links. Turn one off to make another.");
    for (const text of Object.values(CAP_TEXT)) expect(text).not.toMatch(/token|revoke|expire/i);
  });
});
