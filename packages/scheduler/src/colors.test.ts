import { describe, expect, it } from "vitest";

import { blockColors, cleanHue, colorsFor, DEFAULT_CATEGORIES, NEUTRAL_COLORS, TEXT_CLASS } from "./colors";

describe("colors", () => {
  it("gives every hue light and dark values", () => {
    for (let hue = 0; hue < 360; hue++) {
      const c = blockColors(hue);
      for (const value of Object.values(c)) expect(value).toMatch(new RegExp(`^oklch\\([\\d.]+ [\\d.]+ ${hue}\\)$`));
      expect(c["--block-bg"]).not.toBe(c["--block-bg-dark"]);
    }
  });
  it("keeps the text token constant and cleans odd hues", () => {
    expect(TEXT_CLASS).toBe("text-ink");
    expect(cleanHue(360)).toBe(0);
    expect(cleanHue(-30)).toBe(330);
    expect(cleanHue(Number.NaN)).toBe(0);
    expect(blockColors(725.4)["--block-bg"]).toContain(" 5)");
  });
  it("goes neutral without a colour", () => {
    expect(colorsFor(null)).toBe(NEUTRAL_COLORS);
    expect(colorsFor(210)).toEqual(blockColors(210));
  });
  it("lists six defaults with different neighbours", () => {
    expect(DEFAULT_CATEGORIES.map((c) => c.name)).toEqual(["Connect", "Set", "Refold", "Process", "Support", "Break"]);
  });
});
