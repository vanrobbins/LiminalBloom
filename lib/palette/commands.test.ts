import { describe, expect, it } from "vitest";

import { BUILTIN_ROLES, type BuiltinRoleKey } from "@/lib/access/roles";

import { adjustCommands, commandsFor } from "./commands";
import type { PaletteIndex, PaletteProducts } from "./types";

const stores = [{ id: "s1", name: "Main St" }];
const labels = (switches: readonly string[], opts: { stores?: typeof stores; theme?: "light" | "dark" } = {}) =>
  commandsFor({ switches: switches as never }, opts.stores ?? stores, "s1", opts.theme ?? "light").map((c) => c.label);
const forRole = (key: BuiltinRoleKey) => labels(BUILTIN_ROLES.find((r) => r.key === key)!.switches);

const GO_TO = ["Hub", "Products", "Layout", "Planograms", "Store", "Account", "Two-step sign-in", "Help", "Products not placed", "Sold out products", "Tasks", "Overdue tasks", "Schedule", "Today's VM schedule", "My Day"];
const EVERYONE = [...GO_TO, "Switch to dark theme", "Create a store"];
const EDITOR = ["Add product", "Categories", "Import products", "Edit the store map"];
const SETUP = ["Set up the store"]; // any step switch (0.8.9)
const REVIEW = ["Waiting for review"]; // planograms.publish (0.7.5)
const TASKS = ["New task"]; // tasks.manage (0.8.1)

describe("commandsFor, per built-in role (spec §3.3)", () => {
  it("gives a Store Manager and an Assistant Manager everything, Roles included, and the Store Manager AI connection too", () => {
    const base = [...EVERYONE, ...SETUP, ...REVIEW, ...EDITOR, ...TASKS, "Roles and permissions", "Weekly stock log"];
    expect(forRole("assistant_manager").slice().sort()).toEqual(base.slice().sort());
    expect(forRole("store_manager").slice().sort()).toEqual([...base, "AI connection"].sort());
  });

  it("offers AI connection only with ai.connect, and it opens the Store page card", () => {
    expect(labels(["view", "ai.connect"])).toContain("AI connection");
    expect(labels(["view", "store.settings"])).not.toContain("AI connection");
    const command = commandsFor({ switches: ["view", "ai.connect"] as never }, stores, "s1", "light").find((c) => c.label === "AI connection");
    expect(command && "target" in command ? command.target : null).toEqual({ href: "/store#ai" });
  });

  it("offers Set up the store to anyone with a step's switch, pointing at /setup", () => {
    for (const sw of ["layout.edit", "products.edit", "planograms.draft", "people.manage"]) expect(labels(["view", sw])).toContain("Set up the store");
    expect(labels(["view", "ai.connect"])).not.toContain("Set up the store");
    expect(forRole("sales_associate")).not.toContain("Set up the store");
    const command = commandsFor({ switches: ["view", "layout.edit"] as never }, stores, "s1", "light").find((c) => c.label === "Set up the store");
    expect(command && "target" in command ? command.target : null).toEqual({ href: "/setup" });
  });

  it("offers Waiting for review only to those who may publish", () => {
    expect(labels(["view", "planograms.publish"])).toContain("Waiting for review");
    expect(labels(["view", "planograms.draft"])).not.toContain("Waiting for review");
  });

  it("offers the Weekly stock log only to those who may send it", () => {
    expect(labels(["view", "stock.report"])).toContain("Weekly stock log");
    expect(labels(["view", "products.edit"])).not.toContain("Weekly stock log");
  });

  it("gives a VM Manager the editor actions but not Roles and permissions", () => {
    expect(forRole("vm_manager").slice().sort()).toEqual([...EVERYONE, ...SETUP, ...REVIEW, ...EDITOR, ...TASKS].sort());
  });

  it("offers Tasks and Overdue tasks to everyone with view, and New task only with tasks.manage", () => {
    for (const key of ["vm_worker", "sales_associate"] as const) {
      expect(forRole(key)).toEqual(expect.arrayContaining(["Tasks", "Overdue tasks"]));
      expect(forRole(key)).not.toContain("New task");
    }
    expect(labels(["view", "tasks.manage"])).toContain("New task");
    expect(labels(["view", "planograms.publish", "people.manage"])).not.toContain("New task");
  });

  it("never offers Start or Complete: one stray Enter must not change data", () => {
    expect(labels(["view", "tasks.manage"]).filter((l) => /start|complete/i.test(l))).toEqual([]);
  });

  it("points Tasks and Overdue tasks at the right lists", () => {
    const targets = Object.fromEntries(commandsFor({ switches: ["view"] as never }, stores, "s1", "light").map((c) => [c.label, "target" in c && "href" in c.target ? c.target.href : null]));
    expect(targets["Tasks"]).toBe("/tasks");
    expect(targets["Overdue tasks"]).toBe("/tasks?view=everyone&status=overdue");
    expect(targets["Schedule"]).toBe("/schedule");
    expect(targets["Today's VM schedule"]).toBe("/schedule?view=day");
    expect(targets["My Day"]).toBe("/my-day");
  });

  it("gives a VM Worker and a Sales Associate pages and the common actions only", () => {
    for (const key of ["vm_worker", "sales_associate"] as const) {
      expect(forRole(key).slice().sort()).toEqual([...EVERYONE, ...(key === "vm_worker" ? SETUP : [])].sort());
    }
  });
});

describe("commandsFor, the rest", () => {
  it("gives a custom role view + layout.edit the map editor and no Add product", () => {
    const out = labels(["view", "layout.edit"]);
    expect(out).toContain("Edit the store map");
    expect(out).not.toContain("Add product");
    expect(out).not.toContain("Categories");
    expect(out).not.toContain("Roles and permissions");
  });

  it("offers each other store to switch to, and none when there is only one", () => {
    expect(labels(["view"])).not.toContain("Switch to Main St");
    const two = labels(["view"], { stores: [...stores, { id: "s2", name: "Elm Ave" }] });
    expect(two).toContain("Switch to Elm Ave");
    expect(two).not.toContain("Switch to Main St");
  });

  it("lists company stores in the switcher's order and finds them by company and region", () => {
    const grouped = [
      { id: "s2", name: "Elm Ave", companyId: "co", companyName: "Acme Coffee", regionName: "North" },
      { id: "s3", name: "Corner Cafe", companyId: null, companyName: null, regionName: null },
      { id: "s4", name: "Harbor", companyId: "co", companyName: "Acme Coffee", regionName: null },
      { id: "s1", name: "Main St", companyId: null, companyName: null, regionName: null },
    ];
    const commands = commandsFor({ switches: ["view"] }, grouped, "s1", "light");
    const storeCommands = commands.filter((c) => c.id.startsWith("action:store:"));
    expect(storeCommands.map((c) => c.label)).toEqual(["Switch to Elm Ave", "Switch to Harbor", "Switch to Corner Cafe"]);
    expect(storeCommands[0].keywords).toContain("North");
    expect(storeCommands[0].keywords).toContain("Acme Coffee");
  });

  it("names the opposite theme", () => {
    expect(labels(["view"], { theme: "dark" })).toContain("Switch to light theme");
    expect(labels(["view"], { theme: "light" })).toContain("Switch to dark theme");
  });

  it("points at the right places", () => {
    const all = commandsFor({ switches: BUILTIN_ROLES[0].switches }, stores, "s1", "light");
    const target = (label: string) => (all.find((c) => c.label === label) as { target: unknown }).target;
    expect(target("Store")).toEqual({ href: "/store" });
    expect(target("Roles and permissions")).toEqual({ href: "/store/roles" });
    expect(target("Products not placed")).toEqual({ href: "/products?place=unplaced" });
    expect(target("Sold out products")).toEqual({ href: "/products?status=sold_out" });
    expect(target("Edit the store map")).toEqual({ href: "/layout/edit" });
    expect(target("Switch to dark theme")).toEqual({ theme: true });
    expect(target("Create a store")).toEqual({ href: "/create-store" });
  });

  it("finds Store by its keywords", () => {
    const store = commandsFor({ switches: ["view"] }, stores, "s1", "light").find((c) => c.label === "Store");
    expect(store?.keywords).toContain("people");
  });

  it("lists the pages under Go to and the rest under Actions", () => {
    const out = commandsFor({ switches: BUILTIN_ROLES[0].switches }, stores, "s1", "light");
    expect(out.filter((c) => c.kind === "page").map((c) => c.label)).toEqual([...GO_TO, ...SETUP, ...REVIEW, "AI connection"]);
    expect(out.find((c) => c.label === "Waiting for review" && c.kind === "page")).toMatchObject({ target: { href: "/planograms#review" } });
    expect(out.filter((c) => c.kind === "action").length).toBeGreaterThan(0);
  });
});

// 0.7.0.9 (DECISIONS 11-17, Q7): Quick Adjust <fixture> and Adjust <product> extend spec §3.3 on purpose.
describe("adjustCommands", () => {
  const index: PaletteIndex = {
    planograms: [
      { fixtureId: "f1", name: "Front table", typeHint: "Table", zoneName: "Entry", state: "Version 3", published: true },
      { fixtureId: "f2", name: "Wall A", zoneName: "Denim", state: "Draft" },
    ],
    zones: [],
  };
  const found: PaletteProducts = {
    products: [
      { id: "p1", name: "Navy Tee", styleNumber: "NT-1", brand: null, color: "Black", status: "sold_out", place: "Front table", more: 0, adjustFixtureId: "f1" },
      { id: "p2", name: "Black Pant", styleNumber: "BP-1", brand: null, color: "Black", status: "in_stock", place: "Wall A", more: 0 },
    ],
    total: 2,
  };
  const drafter = { switches: ["view", "planograms.draft"] as never };
  const labels = (holder: { switches: never }, i: PaletteIndex | null = index, p: PaletteProducts | null = found) => adjustCommands(holder, i, p).map((c) => c.label);

  it("offers Quick Adjust for a planogram with a published version, and Adjust for a product the answer names a fixture for", () => {
    expect(labels(drafter)).toEqual(["Quick Adjust Front table", "Adjust Navy Tee"]);
  });

  it("points them at the adjust page, the product one with ?product=, as actions", () => {
    const [fixture, product] = adjustCommands(drafter, index, found);
    expect(fixture).toMatchObject({ kind: "action", id: "action:adjust:planogram:f1", target: { href: "/planograms/f1/adjust" } });
    expect(product).toMatchObject({ kind: "action", id: "action:adjust:product:p1", target: { href: "/planograms/f1/adjust?product=p1" } });
  });

  it("needs planograms.draft: nothing for publish alone, for view, or for the built-in roles without it", () => {
    expect(labels({ switches: ["view", "planograms.publish"] as never })).toEqual([]);
    expect(labels({ switches: ["view", "products.stock"] as never })).toEqual([]);
    expect(labels({ switches: BUILTIN_ROLES.find((r) => r.key === "sales_associate")!.switches as never })).toEqual([]);
    expect(labels({ switches: BUILTIN_ROLES.find((r) => r.key === "vm_worker")!.switches as never }).length).toBe(2);
  });

  it("is empty until the answers arrive", () => {
    expect(labels(drafter, null, null)).toEqual([]);
    expect(labels(drafter, index, null)).toEqual(["Quick Adjust Front table"]);
  });

  it("is a separate list: commandsFor never carries them, so the empty-query Actions stay as the spec's table", () => {
    expect(commandsFor(drafter, stores, "s1", "light").some((c) => c.label.includes("Adjust"))).toBe(false);
  });
});

describe("commandsFor, Personal schedules (SCHEDULE_APP_URL, 0.8.4b)", () => {
  const SCHEDULE_URL = "https://schedule.example.test";
  const scheduleLine = (url: string | null) =>
    commandsFor({ switches: ["view"] as never }, stores, "s1", "light", false, false, false, url).find((c) => c.label === "Personal schedules");

  it("is absent without the env", () => {
    expect(labels(["view"])).not.toContain("Personal schedules");
    expect(scheduleLine(null)).toBeUndefined();
  });

  it("is present with the env, opens the external URL, and needs view", () => {
    const line = scheduleLine(SCHEDULE_URL);
    expect(line).toBeDefined();
    expect(line && "target" in line ? line.target : null).toEqual({ external: SCHEDULE_URL });
    expect(commandsFor({ switches: [] as never }, stores, "s1", "light", false, false, false, SCHEDULE_URL).map((c) => c.label)).not.toContain("Personal schedules");
  });
});
