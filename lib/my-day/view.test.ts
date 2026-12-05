import { describe, expect, it } from "vitest";

import { hubView } from "./view";

describe("hubView", () => {
  it("opens to VM only during the viewer's VM time", () => {
    expect(hubView(undefined, "during")).toBe("vm");
    expect(hubView(undefined, "before")).toBe("floor");
    expect(hubView(undefined, "after")).toBe("floor");
  });
  it("lets ?view override one visit", () => {
    expect(hubView("floor", "during")).toBe("floor");
    expect(hubView("vm", "before")).toBe("vm");
    expect(hubView(["vm", "floor"], "after")).toBe("vm");
  });
  it("ignores junk and falls back to the time rule", () => {
    expect(hubView("nope", "during")).toBe("vm");
    expect(hubView("", "after")).toBe("floor");
  });
  it("is Floor with no blocks today, whatever is asked", () => {
    expect(hubView("vm", "none")).toBe("floor");
    expect(hubView(undefined, "none")).toBe("floor");
  });
});
