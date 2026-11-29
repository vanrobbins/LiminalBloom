import { describe, expect, it } from "vitest";

import { parseRefId, refId, wideView } from "./wide-roles-rows";

const def = (id: string, name: string, rank: number) => ({ id, name, rank, version: 2, switches: ["view" as const], requiresTwoFactor: false });
const DEFS = [def("w1", "Educator", 450), def("w2", "Greeter", 550)];

describe("wideView", () => {
  it("lists the ladder in order: built-ins inert at their default names, company-wide roles editable", () => {
    const view = wideView(DEFS, true, ["view"], ["Pioneer Place", "Mill Street"]);
    expect(view.roles.map((r) => r.name)).toEqual(["Store Manager", "Assistant Manager", "Visual Merchandising Manager", "Visual Merchandising Worker", "Educator", "Sales Associate", "Greeter"]);
    const builtin = view.roles.filter((r) => r.builtin !== null);
    expect(builtin.every((r) => r.inert && !r.editable && r.upId === null && r.downId === null)).toBe(true);
    const educator = view.roles.find((r) => r.name === "Educator");
    expect(educator).toMatchObject({ id: "w1", editable: true, company: null });
    expect(educator?.inert).toBeFalsy();
  });

  it("moves a role past its ladder neighbour, never above Store Manager", () => {
    const view = wideView([def("w1", "Educator", 150), def("w2", "Greeter", 550)], true, ["view"], []);
    const [first, last] = [view.roles.find((r) => r.id === "w1"), view.roles.find((r) => r.id === "w2")];
    expect(first?.upId).toBeNull();
    expect(first?.downId).toBe("builtin:assistant_manager");
    expect(last?.upId).toBe("builtin:sales_associate");
    expect(last?.downId).toBeNull();
  });

  it("offers Below every ladder role, defaults to Sales Associate, and names built-ins as each store's own in the delete list", () => {
    const view = wideView(DEFS, true, ["view"], ["A"]);
    expect(view.placements).toHaveLength(7);
    expect(view.wide?.defaultBelowId).toBe("builtin:sales_associate");
    expect(view.wide?.destinations).toContainEqual({ id: "builtin:sales_associate", name: "Sales Associate (each store's own)" });
    expect(view.wide?.destinations).toContainEqual({ id: "w1", name: "Educator" });
  });

  it("is read-only without company.roles: no edits, no moves, no store names", () => {
    const view = wideView(DEFS, false, [], ["Pioneer Place"]);
    expect(view.roles.some((r) => r.editable || r.upId || r.downId)).toBe(false);
    expect(view.wide).toMatchObject({ canEdit: false, stores: [] });
  });
});

describe("ladder ids", () => {
  it("round-trips a built-in and a company-wide role, and refuses an unknown built-in", () => {
    expect(parseRefId(refId({ kind: "builtin", key: "vm_worker" }))).toEqual({ kind: "builtin", key: "vm_worker" });
    expect(parseRefId("w1")).toEqual({ kind: "company", id: "w1" });
    expect(parseRefId("builtin:nope")).toBeNull();
  });
});
