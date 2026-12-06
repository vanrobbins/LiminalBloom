import { describe, expect, it } from "vitest";

import { BUILTIN_ROLES, type BuiltinRoleKey } from "@/lib/access/roles";
import type { Switch } from "@/lib/access/switches";

import { SWITCHES } from "@/lib/access/switches";

import { CARD_ORDER, HUB_BY_SWITCH, cardAllowed, hubCardsFor, partAllowed, readsFor, shownCards } from "./cards";
import type { CardKey, HomeData } from "./types";

const holder = (switches: Switch[]) => ({ switches });
const roleHolder = (key: BuiltinRoleKey) => holder([...BUILTIN_ROLES.find((r) => r.key === key)!.switches]);
const allowed = (h: { switches: readonly Switch[] }) => CARD_ORDER.filter((k) => cardAllowed(h, k));

// Spec 0.8.5 section 4.4 (corrected in H0): every card each built-in role can see, in order.
const TABLE: Record<BuiltinRoleKey, CardKey[]> = {
  store_manager: ["setup", "myDay", "yourTasks", "drafts", "teamTasks", "review", "planograms", "vmTime", "soldOut", "stockLog", "invitations", "notPlaced", "onSale", "ai", "published", "changes"],
  assistant_manager: ["setup", "myDay", "yourTasks", "drafts", "teamTasks", "review", "planograms", "vmTime", "soldOut", "stockLog", "invitations", "notPlaced", "onSale", "published", "changes"],
  vm_manager: ["setup", "myDay", "yourTasks", "drafts", "teamTasks", "review", "planograms", "vmTime", "soldOut", "invitations", "notPlaced", "onSale", "published"],
  vm_worker: ["setup", "myDay", "yourTasks", "drafts", "planograms", "soldOut", "notPlaced", "onSale", "published"],
  sales_associate: ["myDay", "yourTasks", "soldOut", "published"],
};

// The gates before 0.8.5 (card -> any-of switches); only soldOut and notPlaced widened.
const OLD_GATES: Record<Exclude<CardKey, "onSale" | "ai" | "stockLog">, Switch[]> = {
  setup: ["planograms.draft", "layout.edit", "products.edit", "people.manage"],
  myDay: ["view"],
  yourTasks: ["view"],
  teamTasks: ["tasks.manage"],
  vmTime: ["schedule.edit"],
  planograms: ["planograms.draft", "planograms.publish"],
  review: ["planograms.publish"],
  soldOut: ["planograms.draft", "products.stock"],
  drafts: ["planograms.draft"],
  invitations: ["people.manage"],
  notPlaced: ["planograms.draft", "products.edit"],
  published: ["view"],
  changes: ["roles.manage"],
};

describe("HUB_BY_SWITCH", () => {
  it("has an entry for every switch, and only store.settings brings nothing", () => {
    expect(Object.keys(HUB_BY_SWITCH).sort()).toEqual([...SWITCHES].sort());
    expect(SWITCHES.filter((s) => HUB_BY_SWITCH[s].length === 0)).toEqual(["store.settings"]);
  });
  it("lists every card under some switch, and CARD_ORDER holds each card once", () => {
    const named = new Set(Object.values(HUB_BY_SWITCH).flat());
    expect([...named].sort()).toEqual([...CARD_ORDER].sort());
    expect(new Set(CARD_ORDER).size).toBe(CARD_ORDER.length);
  });
  it("derives the gates: each card is allowed by exactly the switches that name it, and the old gates are kept", () => {
    for (const key of CARD_ORDER) {
      const byMap = SWITCHES.filter((s) => HUB_BY_SWITCH[s].includes(key));
      for (const s of SWITCHES) expect(cardAllowed(holder([s]), key)).toBe(byMap.includes(s));
    }
    for (const [key, switches] of Object.entries(OLD_GATES)) for (const s of SWITCHES) expect(cardAllowed(holder([s]), key as CardKey)).toBe(switches.includes(s));
  });
  it("lists the cards a switch set brings, in order", () => {
    expect(hubCardsFor(["view", "products.sale"])).toEqual(["myDay", "yourTasks", "onSale", "published"]);
    expect(hubCardsFor([])).toEqual([]);
    for (const [key, cards] of Object.entries(TABLE)) expect(hubCardsFor(roleHolder(key as BuiltinRoleKey).switches)).toEqual(cards);
  });
});

describe("partAllowed", () => {
  it("gives each part to its own switches only", () => {
    expect(partAllowed(holder(["products.stock"]), "soldOut.list")).toBe(true);
    expect(partAllowed(holder(["products.stock"]), "soldOut.onDisplay")).toBe(false);
    expect(partAllowed(holder(["planograms.draft"]), "soldOut.list")).toBe(false);
    expect(partAllowed(holder(["planograms.draft"]), "soldOut.onDisplay")).toBe(true);
    expect(partAllowed(holder(["products.edit"]), "notPlaced.products")).toBe(true);
    expect(partAllowed(holder(["products.edit"]), "notPlaced.fixtures")).toBe(false);
    expect(partAllowed(holder(["planograms.draft"]), "notPlaced.fixtures")).toBe(true);
  });
});

describe("cardAllowed", () => {
  it("has the fixed card order", () => {
    // 0.8.5 spec 4.3: four bands; drafts beside yourTasks, review before planograms, stockLog and onSale new.
    expect(CARD_ORDER).toEqual(["setup", "myDay", "yourTasks", "drafts", "teamTasks", "review", "planograms", "vmTime", "soldOut", "stockLog", "invitations", "notPlaced", "onSale", "ai", "published", "changes"]);
  });

  for (const [key, cards] of Object.entries(TABLE)) {
    it(`${key} gets exactly its default cards`, () => {
      expect(allowed(roleHolder(key as BuiltinRoleKey))).toEqual(cards);
    });
  }

  it("a custom role with view + planograms.publish gets card 2 and not 4", () => {
    const h = holder(["view", "planograms.publish"]);
    expect(cardAllowed(h, "planograms")).toBe(true);
    expect(cardAllowed(h, "notPlaced")).toBe(false);
    expect(cardAllowed(h, "soldOut")).toBe(false);
  });

  it("each single switch opens its own cards", () => {
    expect(allowed(holder(["view"]))).toEqual(["myDay", "yourTasks", "published"]);
    expect(allowed(holder(["view", "tasks.manage"]))).toEqual(["myDay", "yourTasks", "teamTasks", "published"]);
    expect(allowed(holder(["products.stock"]))).toEqual(["soldOut"]);
    expect(allowed(holder(["products.sale"]))).toEqual(["onSale"]);
    expect(allowed(holder(["stock.report"]))).toEqual(["stockLog"]);
    expect(allowed(holder(["store.settings"]))).toEqual([]);
    expect(allowed(holder(["layout.edit"]))).toEqual(["setup"]);
    expect(allowed(holder(["ai.connect"]))).toEqual(["ai"]);
    expect(allowed(holder(["products.edit"]))).toEqual(["setup", "notPlaced"]);
    expect(allowed(holder(["people.manage"]))).toEqual(["setup", "invitations"]);
    expect(allowed(holder(["roles.manage"]))).toEqual(["changes"]);
    expect(allowed(holder(["planograms.draft"]))).toEqual(["setup", "drafts", "planograms", "soldOut", "notPlaced"]);
    expect(allowed(holder(["planograms.publish"]))).toEqual(["review", "planograms"]);
    expect(allowed(holder(["schedule.edit"]))).toEqual(["vmTime"]);
  });
});

describe("readsFor", () => {
  it("gives a Sales Associate only the home batch", () => {
    expect(readsFor(roleHolder("sales_associate"))).toEqual({ tasks: true, teamTasks: false, vmTime: false, planograms: false, summaries: false, invitations: false, activity: false, soldOut: false, soldOutList: true, onSale: false, ai: false, stockLog: false, review: false, drafts: false, batch: true });
  });
  it("counts sold-out products on display only for planograms.draft, never for publish alone", () => {
    expect(readsFor(holder(["view", "planograms.draft"])).soldOut).toBe(true);
    expect(readsFor(holder(["view", "planograms.publish"])).soldOut).toBe(false);
    expect(readsFor(holder(["view", "products.stock"])).soldOut).toBe(false);
  });
  it("reads Sold out's list only with products.stock, On sale only with products.sale, the stock log only with stock.report", () => {
    expect(readsFor(holder(["view", "planograms.draft"]))).toMatchObject({ soldOutList: false, onSale: false, stockLog: false });
    expect(readsFor(holder(["view", "products.stock"])).soldOutList).toBe(true);
    expect(readsFor(holder(["view", "products.sale"])).onSale).toBe(true);
    expect(readsFor(holder(["view", "stock.report"])).stockLog).toBe(true);
    expect(readsFor(holder(["view"]))).toMatchObject({ soldOutList: false, onSale: false, stockLog: false });
  });
  it("reads planograms for draft, publish or layout.edit", () => {
    for (const s of ["planograms.draft", "planograms.publish", "layout.edit"] as const) expect(readsFor(holder(["view", s])).planograms).toBe(true);
    expect(readsFor(holder(["view", "products.edit", "people.manage", "roles.manage"])).planograms).toBe(false);
  });
  it("reads planogram summaries only for draft or publish, not layout.edit alone", () => {
    expect(readsFor(holder(["view", "layout.edit"])).summaries).toBe(false);
    for (const s of ["planograms.draft", "planograms.publish"] as const) expect(readsFor(holder(["view", s])).summaries).toBe(true);
  });
  it("reads the review queue only for publishers and the viewer's own rounds only for drafters", () => {
    expect(readsFor(holder(["view", "planograms.publish"]))).toMatchObject({ review: true, drafts: false });
    expect(readsFor(holder(["view", "planograms.draft"]))).toMatchObject({ review: false, drafts: true });
    expect(readsFor(holder(["view", "products.stock"]))).toMatchObject({ review: false, drafts: false });
  });
  it("reads the viewer's own tasks for everyone and the team's only with tasks.manage", () => {
    expect(readsFor(holder(["view"]))).toMatchObject({ tasks: true, teamTasks: false });
    expect(readsFor(holder(["view", "planograms.publish", "people.manage"])).teamTasks).toBe(false);
    expect(readsFor(holder(["view", "tasks.manage"])).teamTasks).toBe(true);
  });
  it("reads VM time only for schedule.edit", () => {
    expect(readsFor(holder(["view", "tasks.manage", "planograms.draft"])).vmTime).toBe(false);
    expect(readsFor(holder(["view", "schedule.edit"])).vmTime).toBe(true);
  });
  it("reads invitations only with people.manage", () => {
    expect(readsFor(holder(["view", "roles.manage", "planograms.draft"])).invitations).toBe(false);
    expect(readsFor(holder(["view", "people.manage"])).invitations).toBe(true);
  });
  it("reads activity only with roles.manage", () => {
    expect(readsFor(holder(["view", "people.manage"])).activity).toBe(false);
    expect(readsFor(holder(["view", "roles.manage"])).activity).toBe(true);
  });
  it("always runs the home batch", () => {
    expect(readsFor(holder([])).batch).toBe(true);
  });
});

describe("shownCards", () => {
  const mine = { id: "t", title: "Fold denim", note: null, state: "not_started" as const, dueDate: null, startedAt: null, completedAt: null, completedByName: null, setVersion: null, createdByName: "Jo", createdAt: new Date(0), version: 1, assigneeId: null, assigneeName: null, leftStore: false, planogramId: null, adjustmentId: null, fixtureId: null, fixtureName: null, floor: null };
  const full: HomeData = {
    setup: { steps: [], required: 5, done: 4, skipped: 0, remaining: 1, next: "map" },
    myDay: { today: "2026-11-16", window: "during", blocks: [], unscheduled: 0 },
    yourTasks: { rows: [mine], total: 1, today: "2026-11-16" },
    teamTasks: { rows: [mine], total: 1, overdue: 0, unassigned: 1, today: "2026-11-16" },
    planograms: { rows: [{ fixtureId: "a", name: "A", typeLabel: "Rack", publishedVersion: null, publishedAt: null, hasDraft: true, dueDate: null, overdue: false }], total: 1, today: "2026-11-16" },
    invitations: [{ id: "i", email: "a@b.c", roleName: "VM Worker", state: "pending", expiresAt: new Date(0) }],
    soldOut: { list: { count: 3, rows: [] }, onDisplay: 3 },
    onSale: { count: 2, rows: [] },
    ai: { requests: 3, stopped: 0, top: null },
    stockLog: { week: "2026-11-09" },
    review: { rows: [{ id: "r", fixtureId: "a", fixtureName: "A", kind: "planogram" as const, sentByName: "Jo", sentNote: null, createdAt: new Date(0) }], total: 1, now: new Date(0) },
    drafts: [{ id: "r2", fixtureId: "a", fixtureName: "A", kind: "planogram" as const, status: "Waiting for review" }],
    notPlaced: { products: 2, fixtures: 0 },
    published: [{ fixtureId: "a", fixtureName: "A", version: 1, publisherName: "Pat", publishedAt: new Date(0) }],
    changes: [{ id: "e", text: "Pat changed a role", at: new Date(0) }],
    vmTime: { tasks: [{ id: "k", title: "Reset the front table", dueDate: "2026-11-18", assignee: "Unassigned" }], planograms: [], total: 1, weekHasDays: true, today: "2026-11-16" },
  };

  it("returns allowed, non-empty cards in order", () => {
    expect(shownCards(roleHolder("store_manager"), full)).toEqual(CARD_ORDER);
    expect(shownCards(roleHolder("vm_worker"), full)).toEqual(["setup", "myDay", "yourTasks", "drafts", "planograms", "soldOut", "notPlaced", "onSale", "published"]);
    expect(shownCards(holder(["view", "planograms.publish"]), full)).toEqual(["myDay", "yourTasks", "review", "planograms", "published"]);
  });
  it("hides My Day for a viewer with no block today", () => {
    expect(shownCards(roleHolder("vm_worker"), { ...full, myDay: { ...full.myDay!, window: "none" } })).not.toContain("myDay");
    expect(shownCards(roleHolder("vm_worker"), { ...full, myDay: undefined })).not.toContain("myDay");
  });
  it("hides empty cards and cards with no data", () => {
    const data: HomeData = { ...full, vmTime: undefined, myDay: undefined, setup: { steps: [], required: 5, done: 5, skipped: 0, remaining: 0, next: null }, planograms: { rows: [], total: 0, today: "2026-11-16" }, invitations: undefined, soldOut: { list: { count: 0, rows: [] }, onDisplay: 0 }, onSale: { count: 0, rows: [] }, ai: undefined, stockLog: undefined, notPlaced: { products: 0, fixtures: 0 }, changes: [], review: { rows: [], total: 0, now: new Date(0) }, drafts: [] };
    expect(shownCards(roleHolder("store_manager"), { ...data, yourTasks: { rows: [], total: 0, today: "2026-11-16" }, teamTasks: { rows: [], total: 0, overdue: 0, unassigned: 0, today: "2026-11-16" } })).toEqual(["published"]);
  });
  it("shows VM time with rows, or with nothing due but no schedule day this week, and hides it when nothing is due and a day exists", () => {
    const hub = { tasks: [], planograms: [], today: "2026-11-16", total: 0, weekHasDays: true };
    expect(shownCards(holder(["schedule.edit"]), { vmTime: hub })).toEqual([]);
    expect(shownCards(holder(["schedule.edit"]), { vmTime: { ...hub, weekHasDays: false } })).toEqual(["vmTime"]);
    expect(shownCards(holder(["schedule.edit"]), { vmTime: { ...hub, total: 2 } })).toEqual(["vmTime"]);
    expect(shownCards(holder(["view"]), { vmTime: { ...hub, total: 2 } })).toEqual([]);
  });
  it("shows Not placed when only one count is above zero", () => {
    expect(shownCards(roleHolder("vm_worker"), { notPlaced: { products: 0, fixtures: 3 } })).toEqual(["notPlaced"]);
  });
  it("shows Sold out when any part it was given has something, and never to a viewer who holds neither part's switch", () => {
    expect(shownCards(roleHolder("vm_worker"), { soldOut: { onDisplay: 1 } })).toEqual(["soldOut"]);
    expect(shownCards(roleHolder("vm_worker"), { soldOut: { list: { count: 2, rows: [] } } })).toEqual(["soldOut"]);
    expect(shownCards(roleHolder("vm_worker"), { soldOut: { list: { count: 0, rows: [] }, onDisplay: 0 } })).toEqual([]);
    expect(shownCards(holder(["view", "planograms.publish"]), { soldOut: { onDisplay: 4 } })).toEqual([]);
  });
  it("shows On sale and the stock log only with their switches and something to say", () => {
    expect(shownCards(holder(["products.sale"]), { onSale: { count: 1, rows: [] } })).toEqual(["onSale"]);
    expect(shownCards(holder(["products.stock"]), { onSale: { count: 1, rows: [] } })).toEqual([]);
    expect(shownCards(holder(["stock.report"]), { stockLog: { week: "2026-11-09" } })).toEqual(["stockLog"]);
    expect(shownCards(holder(["stock.report"]), {})).toEqual([]);
  });
  it("never shows data a viewer is not allowed", () => {
    expect(shownCards(roleHolder("sales_associate"), full)).toEqual(["myDay", "yourTasks", "soldOut", "published"]);
    // Team tasks data sent to someone without tasks.manage is not shown.
    expect(shownCards(roleHolder("vm_worker"), full)).not.toContain("teamTasks");
  });
  it("is empty when nothing applies", () => {
    expect(shownCards(roleHolder("sales_associate"), {})).toEqual([]);
  });
});

describe("the AI this week card", () => {
  it("is for ai.connect only, and hides with no data", () => {
    expect(cardAllowed(holder(["ai.connect"]), "ai")).toBe(true);
    expect(cardAllowed(holder(["view", "store.settings"]), "ai")).toBe(false);
    expect(shownCards(holder(["ai.connect"]), {})).toEqual([]);
    expect(shownCards(holder(["ai.connect"]), { ai: { requests: 1, stopped: 0, top: null } })).toEqual(["ai"]);
    expect(readsFor(holder(["ai.connect"])).ai).toBe(true);
  });
});
