import { describe, expect, it } from "vitest";

import { screenKey } from "./screen-key";

describe("screenKey", () => {
  it("changes with the version and the published adjustment", () => {
    expect(screenKey(3, null)).not.toBe(screenKey(4, null));
    expect(screenKey(3, null)).not.toBe(screenKey(3, "pub"));
  });
});
