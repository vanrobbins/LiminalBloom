import { describe, expect, it } from "vitest";

import { parseRoom, planogramRoom, storeRoom } from "./rooms";

const A = "0b6f0f0e-4f4e-4d3e-9a0e-1c2d3e4f5a6b";
const B = "7c9e6679-7425-40de-944b-e07fc1f90ae7";

describe("room ids", () => {
  it("builds and parses a store room", () => {
    expect(storeRoom(A)).toBe(`store:${A}`);
    expect(parseRoom(storeRoom(A))).toEqual({ kind: "store", storeId: A });
  });
  it("builds and parses a planogram room", () => {
    expect(planogramRoom(A, B)).toBe(`planogram:${A}:${B}`);
    expect(parseRoom(planogramRoom(A, B))).toEqual({ kind: "planogram", storeId: A, fixtureId: B });
  });
  it.each(["", "store", "store:", "store:abc", `store:${A}:${B}`, `planogram:${A}`, `planogram:${A}:${B}:${A}`, `planogram:${A}:nope`, `other:${A}`, ` store:${A}`, `store:${A} `])("rejects %j", (id) => {
    expect(parseRoom(id)).toBeNull();
  });
});
