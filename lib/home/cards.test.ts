import { describe, expect, it } from "vitest";

import { BUILTIN_ROLES, type BuiltinRoleKey } from "@/lib/access/roles";
import type { Switch } from "@/lib/access/switches";

import { CARD_ORDER, cardAllowed, readsFor, shownCards } from "./cards";
import type { CardKey, HomeData } from "./types";

const holder = (switches: Switch[]) => ({ switches });
const roleHolder = (key: BuiltinRoleKey) => holder([...BUILTIN_ROLES.find((r) => r.key === key)!.switches]);
const allowed = (h: { switches: readonly Switch[] }) => CARD_ORDER.filter((k) => cardAllowed(h, k));

// Spec 0.7.0.6 section 4: what each built-in role sees by default.
const TABLE: Record<BuiltinRoleKey, CardKey[]> = {
  store_manager: ["setup", "yourTasks", "teamTasks", "planograms", "review", "soldOut", "drafts", "invitations", "notPlaced", "published", "changes"],
  assistant_manager: ["setup", "yourTasks", "teamTasks", "planograms", "review", "soldOut", "drafts", "invitations", "notPlaced", "published", "changes"],
  vm_manager: ["setup", "yourTasks", "teamTasks", "planograms", "review", "soldOut", "drafts", "invitations", "notPlaced", "published"],
  vm_worker: ["yourTasks", "planograms", "soldOut", "drafts", "notPlaced", "published"],
  sales_associate: ["yourTasks", "published"],
};

describe("cardAllowed", () => {
  it("has the fixed card order", () => {
    // "Sold out on display" sits right after "Planograms to finish" (0.7.0.9, DECISIONS 11-17 Q6).
    // 0.7.5 (spec §5.3): Waiting for review follows "Planograms to finish"; Your drafts follows "Sold out on display".
    // 0.8.1: Your tasks and Team tasks follow Set up the store.
    expect(CARD_ORDER).toEqual(["setup", "yourTasks", "teamTasks", "planograms", "review", "soldOut", "drafts", "invitations", "notPlaced", "published", "changes"]);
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
    expect(allowed(holder(["view"]))).toEqual(["yourTasks", "published"]);
    expect(allowed(holder(["view", "tasks.manage"]))).toEqual(["yourTasks", "teamTasks", "published"]);
    expect(allowed(holder(["layout.edit"]))).toEqual(["setup"]);
    expect(allowed(holder(["products.edit"]))).toEqual(["setup"]);
    expect(allowed(holder(["people.manage"]))).toEqual(["setup", "invitations"]);
    expect(allowed(holder(["roles.manage"]))).toEqual(["changes"]);
    expect(allowed(holder(["planograms.draft"]))).toEqual(["planograms", "soldOut", "drafts", "notPlaced"]);
    expect(allowed(holder(["planograms.publish"]))).toEqual(["planograms", "review"]);
  });
});

describe("readsFor", () => {
  it("gives a Sales Associate only the home batch", () => {
    expect(readsFor(roleHolder("sales_associate"))).toEqual({ tasks: true, teamTasks: false, planograms: false, summaries: false, invitations: false, activity: false, soldOut: false, review: false, drafts: false, batch: true });
  });
  it("counts sold-out products on display only for planograms.draft, never for publish alone", () => {
    expect(readsFor(holder(["view", "planograms.draft"])).soldOut).toBe(true);
    expect(readsFor(holder(["view", "planograms.publish"])).soldOut).toBe(false);
    expect(readsFor(holder(["view", "products.stock"])).soldOut).toBe(false);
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
    setup: [{ key: "layout", label: "Draw the store layout", href: "/layout/edit" }],
    yourTasks: { rows: [mine], total: 1, today: "2026-11-16" },
    teamTasks: { rows: [mine], total: 1, overdue: 0, unassigned: 1, today: "2026-11-16" },
    planograms: { rows: [{ fixtureId: "a", name: "A", typeLabel: "Rack", publishedVersion: null, publishedAt: null, hasDraft: true, dueDate: null, overdue: false }], total: 1, today: "2026-11-16" },
    invitations: [{ id: "i", email: "a@b.c", roleName: "VM Worker", state: "pending", expiresAt: new Date(0) }],
    soldOut: { products: 3 },
    review: { rows: [{ id: "r", fixtureId: "a", fixtureName: "A", kind: "planogram" as const, sentByName: "Jo", sentNote: null, createdAt: new Date(0) }], total: 1, now: new Date(0) },
    drafts: [{ id: "r2", fixtureId: "a", fixtureName: "A", kind: "planogram" as const, status: "Waiting for review" }],
    notPlaced: { products: 2, fixtures: 0 },
    published: [{ fixtureId: "a", fixtureName: "A", version: 1, publisherName: "Pat", publishedAt: new Date(0) }],
    changes: [{ id: "e", text: "Pat changed a role", at: new Date(0) }],
  };

  it("returns allowed, non-empty cards in order", () => {
    expect(shownCards(roleHolder("store_manager"), full)).toEqual(CARD_ORDER);
    expect(shownCards(roleHolder("vm_worker"), full)).toEqual(["yourTasks", "planograms", "soldOut", "drafts", "notPlaced", "published"]);
    expect(shownCards(holder(["view", "planograms.publish"]), full)).toEqual(["yourTasks", "planograms", "review", "published"]);
  });
  it("hides empty cards and cards with no data", () => {
    const data: HomeData = { ...full, setup: [], planograms: { rows: [], total: 0, today: "2026-11-16" }, invitations: undefined, soldOut: { products: 0 }, notPlaced: { products: 0, fixtures: 0 }, changes: [], review: { rows: [], total: 0, now: new Date(0) }, drafts: [] };
    expect(shownCards(roleHolder("store_manager"), { ...data, yourTasks: { rows: [], total: 0, today: "2026-11-16" }, teamTasks: { rows: [], total: 0, overdue: 0, unassigned: 0, today: "2026-11-16" } })).toEqual(["published"]);
  });
  it("shows Not placed when only one count is above zero", () => {
    expect(shownCards(roleHolder("vm_worker"), { notPlaced: { products: 0, fixtures: 3 } })).toEqual(["notPlaced"]);
  });
  it("shows Sold out on display only with a count above zero, and never to a viewer without planograms.draft", () => {
    expect(shownCards(roleHolder("vm_worker"), { soldOut: { products: 1 } })).toEqual(["soldOut"]);
    expect(shownCards(roleHolder("vm_worker"), { soldOut: { products: 0 } })).toEqual([]);
    expect(shownCards(holder(["view", "planograms.publish"]), { soldOut: { products: 4 } })).toEqual([]);
  });
  it("never shows data a viewer is not allowed", () => {
    expect(shownCards(roleHolder("sales_associate"), full)).toEqual(["yourTasks", "published"]);
    // Team tasks data sent to someone without tasks.manage is not shown.
    expect(shownCards(roleHolder("vm_worker"), full)).not.toContain("teamTasks");
  });
  it("is empty when nothing applies", () => {
    expect(shownCards(roleHolder("sales_associate"), {})).toEqual([]);
  });
});
