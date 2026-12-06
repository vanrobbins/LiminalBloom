import { describe, expect, it } from "vitest";

import { builtinRole } from "@/lib/access/roles";

import { progressLine, setupProgress, setupReads, type SetupFacts, type SetupAi } from "./steps";

const NEW: SetupFacts = { hasOutline: false, zoneCount: 0, fixtureCount: 0, productCount: 0, anyPublished: false, publishedCount: 0, firstPublishedName: null, firstUnpublished: null, memberCount: 0, pendingInvitations: 0, isCompanyStore: false };
const MANAGER = builtinRole("store_manager");
const AI_ON: SetupAi = { state: "not_connected", model: null };
const run = (facts: Partial<SetupFacts> = {}, over: { holder?: { switches: readonly string[] }; skips?: { step: string; name: string }[]; ai?: SetupAi } = {}) =>
  setupProgress({ ...NEW, ...facts }, (over.holder ?? MANAGER) as typeof MANAGER, over.skips ?? [], over.ai ?? null);
const state = (p: ReturnType<typeof run>, key: string) => p.steps.find((s) => s.key === key)?.state;

describe("done is read from the facts", () => {
  it("map needs an outline and a zone", () => {
    expect(state(run({ hasOutline: true }), "map")).toBe("open");
    expect(state(run({ hasOutline: true, zoneCount: 3 }), "map")).toBe("done");
    expect(run({ hasOutline: true, zoneCount: 3 }).steps[0].detail).toBe("3 zones");
  });

  it("fixtures, products, planogram and team each have their own rule", () => {
    const p = run({ hasOutline: true, zoneCount: 1, fixtureCount: 8, productCount: 120, anyPublished: true, publishedCount: 1, firstPublishedName: "Table 1", memberCount: 1 });
    expect(p.steps.map((s) => s.state)).toEqual(["done", "done", "done", "done", "done"]);
    expect(p.steps.map((s) => s.detail)).toEqual(["1 zone", "8 fixtures", "120 products", "Table 1 published", "You and 1 other"]);
  });

  it("team is done by a pending invitation alone, and says so", () => {
    const p = run({ pendingInvitations: 1 });
    expect(state(p, "team")).toBe("done");
    expect(p.steps.find((s) => s.key === "team")?.detail).toBe("Just you · 1 invitation waiting");
  });

  it("team stays done once the one invited person joins, in a company store whose creator has no member row", () => {
    const p = run({ memberCount: 1, pendingInvitations: 0, isCompanyStore: true });
    expect(state(p, "team")).toBe("done");
    expect(p.steps.find((s) => s.key === "team")?.detail).toBe("You and 1 other");
    expect(state(run({ memberCount: 0 }), "team")).toBe("open");
  });

  it("a step done elsewhere is done even when someone skipped it", () => {
    const p = run({ hasOutline: true, zoneCount: 1 }, { skips: [{ step: "map", name: "Sam Lee" }] });
    expect(state(p, "map")).toBe("done");
    expect(p.steps[0].skippedByName).toBeUndefined();
  });

  it("ai is done when ready or capped", () => {
    expect(state(run({}, { ai: { state: "ready", model: "m1" } }), "ai")).toBe("done");
    expect(run({}, { ai: { state: "capped", model: "m1" } }).steps.at(-1)?.detail).toBe("Connected · m1");
    expect(state(run({}, { ai: AI_ON }), "ai")).toBe("open");
  });
});

describe("waiting", () => {
  it("fixtures wait for the map, the planogram for a fixture and a product", () => {
    const p = run();
    expect(state(p, "fixtures")).toBe("waiting");
    expect(p.steps[1].detail).toBe("Draw the map first.");
    expect(p.steps[1].actions).toHaveLength(1);
    expect(state(p, "planogram")).toBe("waiting");
    expect(p.steps[3].detail).toBe("Needs a fixture and a product first.");
    expect(p.steps[3].actions).toEqual([]);
    expect(run({ fixtureCount: 1 }).steps[3].detail).toBe("Needs a product first.");
  });

  it("the planogram step names the first fixture with nothing published", () => {
    const p = run({ hasOutline: true, zoneCount: 1, fixtureCount: 2, productCount: 5, firstUnpublished: { id: "f1", name: "Table 1" } });
    expect(state(p, "planogram")).toBe("open");
    expect(p.steps[3].actions).toEqual([{ label: "Open Table 1", href: "/planograms/f1?setup=1" }]);
  });
});

describe("who sees what", () => {
  it("lists the steps of the switches a role holds", () => {
    const keys = (role: Parameters<typeof builtinRole>[0]) => run({}, { holder: builtinRole(role) }).steps.map((s) => s.key);
    expect(keys("vm_worker")).toEqual(["planogram"]);
    expect(keys("sales_associate")).toEqual([]);
    expect(keys("vm_manager")).toEqual(["map", "fixtures", "products", "planogram", "team"]);
    expect(keys("store_manager")).toEqual(["map", "fixtures", "products", "planogram", "team"]);
  });

  it("shows the ai step only with AI on and ai.connect, as optional and not counted", () => {
    expect(run({}, { ai: null }).steps.some((s) => s.key === "ai")).toBe(false);
    expect(run({}, { holder: builtinRole("vm_manager"), ai: AI_ON }).steps.some((s) => s.key === "ai")).toBe(false);
    const p = run({}, { ai: AI_ON });
    expect(p.steps.at(-1)).toMatchObject({ key: "ai", optional: true });
    expect(p.required).toBe(5);
    expect(p.remaining).toBe(5);
  });

  it("runs no read for a viewer with no step, and reads only what the steps need", () => {
    expect(setupReads(builtinRole("sales_associate"), true)).toEqual({ layout: false, summaries: false, products: false, team: false, ai: false, skips: false });
    expect(setupReads(builtinRole("vm_worker"), true)).toMatchObject({ layout: true, summaries: true, products: true, team: false, ai: true, skips: true });
    expect(setupReads(builtinRole("vm_worker"), false).ai).toBe(false);
    expect(setupReads(MANAGER, false).ai).toBe(false);
  });
});

describe("counts", () => {
  it("counts required steps, skips and what is left, and ends when all are done or skipped", () => {
    const skips = [{ step: "products", name: "Jo" }, { step: "team", name: "Jo" }];
    const p = run({ hasOutline: true, zoneCount: 1, fixtureCount: 1, anyPublished: true, publishedCount: 1 }, { skips });
    expect(p).toMatchObject({ required: 5, done: 3, skipped: 2, remaining: 0, next: null });
    expect(progressLine(p)).toBe("3 of 5 done · 2 skipped");
    expect(progressLine({ required: 5, done: 0, skipped: 0 })).toBe("0 of 5 done");
  });

  it("an open ai step never counts toward what is left", () => {
    const p = run({ hasOutline: true, zoneCount: 1, fixtureCount: 1, productCount: 1, anyPublished: true, publishedCount: 1, memberCount: 1 }, { ai: AI_ON });
    expect(p.remaining).toBe(0);
    expect(p.next).toBeNull();
  });

  it("next is the first open required step", () => {
    expect(run().next).toBe("map");
    expect(run({}, { skips: [{ step: "map", name: "Jo" }] }).next).toBe("products");
  });
});

describe("the products step", () => {
  it("offers the import and Add one, or the catalog in a company store", () => {
    expect(run().steps[2].actions.map((a) => a.href)).toEqual(["/products/import?setup=1", "/products/new?setup=1"]);
    expect(run({ isCompanyStore: true }).steps[2].actions).toEqual([{ label: "Choose from the catalog", href: "/products?catalog=whole&setup=1" }]);
  });
});
