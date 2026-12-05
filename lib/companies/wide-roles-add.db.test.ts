// Adding a company-wide role against the dev database (spec 0.7.1d 4.2): one statement writes the definition and a
// copy in every company store, or nothing. Refusals come in the spec's order and name the store that caused them.

import { eq, sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { db } from "@/db";
import { companyWideRoles } from "@/db/schema";
import { BUILTIN_ROLES } from "@/lib/access/roles";
import { activityText } from "@/lib/access/roles-activity";
import { addCustom, rolesOf } from "@/lib/access/roles-test";
import type { Switch } from "@/lib/access/switches";

import { makeCompanyStore } from "./test-companies";
import { companyLog, definitionsOf, expectCopiesMatch, ladderNames, makeWideCompany, storeEvents, storeRoles, teardownWide } from "./test-wide-roles";
import { addWideRole } from "./wide-roles-add";
import { readCompanyLadder } from "./wide-roles-read";
import { WIDE_ROLE_CAP } from "./wide-roles-text";

afterAll(teardownWide);

const VM_WORKER: Switch[] = ["view", "products.stock", "products.sale", "planograms.draft"];
const BELOW_VMW = { kind: "builtin", key: "vm_worker" } as const;
const educator = { name: "Educator", below: BELOW_VMW, switches: VM_WORKER };
const SHIPPED = BUILTIN_ROLES.map((r) => r.name);

describe("addWideRole", { timeout: 60_000 }, () => {
  it("refuses a built-in default name in any case, so a later store can take the copy, with no store named", async () => {
    const c = await makeWideCompany("wa-builtin", 0);
    expect(await addWideRole(c.company.id, c.owner, { ...educator, name: "Store Manager" })).toEqual({ status: "taken", store: null });
    expect(await addWideRole(c.company.id, c.owner, { ...educator, name: "sales associate" })).toEqual({ status: "taken", store: null });
    expect(await definitionsOf(c.company.id)).toEqual([]);
  });

  it("adds one copy per store directly below the anchor: a plain store, one renumbered, one with a store role in the gap", async () => {
    const c = await makeWideCompany("wa-ok");
    const [plain, full, gap] = c.stores;
    await addCustom(full.id, "Wedge", 401, VM_WORKER);
    await addCustom(gap.id, "Gap role", 450, VM_WORKER);
    const out = await addWideRole(c.company.id, c.owner, educator);
    expect(out).toMatchObject({ status: "added", name: "Educator", stores: 3 });

    const [def] = await definitionsOf(c.company.id);
    expect(def).toMatchObject({ name: "Educator", rank: 450, switches: VM_WORKER, requiresTwoFactor: false, version: 1 });
    expect(await ladderNames(plain.id)).toEqual([...SHIPPED.slice(0, 4), "Educator", SHIPPED[4]]);
    expect((await storeRoles(plain.id)).map((r) => r.rank)).toEqual([100, 200, 300, 400, 450, 500]);
    // The store role in the gap stays below the copy; the copy takes the middle of the room above it.
    expect(await ladderNames(gap.id)).toEqual([...SHIPPED.slice(0, 4), "Educator", "Gap role", SHIPPED[4]]);
    expect((await storeRoles(gap.id)).map((r) => r.rank)).toEqual([100, 200, 300, 400, 425, 450, 500]);
    // No room below Visual Merchandising Worker (400, Wedge 401): the store is renumbered, order kept.
    expect(await ladderNames(full.id)).toEqual([...SHIPPED.slice(0, 4), "Educator", "Wedge", SHIPPED[4]]);
    expect((await storeRoles(full.id)).map((r) => r.rank)).toEqual([100, 200, 300, 400, 500, 600, 700]);
    await expectCopiesMatch(c.company.id, c.stores);
  });

  it("logs a company event and one store event per store, worded as the store's Recent changes read", async () => {
    const c = await makeWideCompany("wa-log");
    await addWideRole(c.company.id, c.owner, educator);
    expect(await companyLog(c.company.id)).toEqual(["wide_role_created"]);
    const events = await storeEvents(c.stores.map((s) => s.id));
    expect(events.map((e) => e.storeId).sort()).toEqual(c.stores.map((s) => s.id).sort());
    expect(events[0]).toMatchObject({ event: "wide_role_created", actorName: "Mara", actorId: c.owner.userId });
    expect(activityText(events[0].event, events[0].actorName, events[0].detail, false)).toBe("Mara (Test company wa-log) added Educator");
  });

  it("defaults two-factor like a store role, and bumps the Store Manager stamp of every store", async () => {
    const c = await makeWideCompany("wa-2fa", 2);
    const stamps = () => Promise.all(c.stores.map(async (s) => (await storeRoles(s.id))[0].updatedAt.getTime()));
    const before = await stamps();
    const manager: Switch[] = ["view", "products.stock", "products.sale", "planograms.draft", "planograms.publish", "tasks.manage", "schedule.edit", "layout.edit", "products.edit", "people.manage"];
    expect(await addWideRole(c.company.id, c.owner, { name: "Floor Lead", below: { kind: "builtin", key: "assistant_manager" }, switches: manager })).toMatchObject({ status: "added" });
    expect(await addWideRole(c.company.id, c.owner, educator)).toMatchObject({ status: "added" });
    expect((await definitionsOf(c.company.id)).map((d) => [d.name, d.requiresTwoFactor])).toEqual([["Floor Lead", true], ["Educator", false]]);
    (await stamps()).forEach((t, i) => expect(t).toBeGreaterThan(before[i]));
    await expectCopiesMatch(c.company.id, c.stores);
  });

  it("places a role below another company-wide role by that role's copy", async () => {
    const c = await makeWideCompany("wa-chain", 2);
    await addWideRole(c.company.id, c.owner, educator);
    const [first] = await definitionsOf(c.company.id);
    expect(await addWideRole(c.company.id, c.owner, { name: "Trainer", below: { kind: "company", id: first.id }, switches: ["view", "products.stock"] })).toMatchObject({ status: "added" });
    for (const s of c.stores) expect(await ladderNames(s.id)).toEqual([...SHIPPED.slice(0, 4), "Educator", "Trainer", SHIPPED[4]]);
    expect((await definitionsOf(c.company.id)).map((d) => d.rank)).toEqual([450, 475]);
    await expectCopiesMatch(c.company.id, c.stores);
  });

  it("refuses a name a store already has, naming the store, and writes nothing", async () => {
    const c = await makeWideCompany("wa-taken");
    await addCustom(c.stores[1].id, "educator", 550, ["view"]);
    expect(await addWideRole(c.company.id, c.owner, educator)).toEqual({ status: "taken", store: c.stores[1].name });
    expect(await definitionsOf(c.company.id)).toEqual([]);
    expect(await storeEvents(c.stores.map((s) => s.id))).toEqual([]);
    for (const s of c.stores) expect((await rolesOf(s.id)).filter((r) => r.name.toLowerCase() === "educator")).toHaveLength(s === c.stores[1] ? 1 : 0);
  });

  it("refuses a name the company already has", async () => {
    const c = await makeWideCompany("wa-taken-co", 1);
    await addWideRole(c.company.id, c.owner, educator);
    expect(await addWideRole(c.company.id, c.owner, { ...educator, name: " EDUCATOR " })).toEqual({ status: "taken", store: null });
  });

  it("refuses the whole add when one store would break nesting, naming that store", async () => {
    const c = await makeWideCompany("wa-nest");
    // In the third store Visual Merchandising Worker cannot draft, so a role below it cannot either.
    await db.execute(sql`update role_definitions set switches = array['view','products.stock','products.sale'] where store_id = ${c.stores[2].id} and builtin = 'vm_worker'`);
    const out = await addWideRole(c.company.id, c.owner, educator);
    expect(out).toMatchObject({ status: "nesting", store: c.stores[2].name, problem: { switch: "planograms.draft", direction: "on" } });
    expect(await definitionsOf(c.company.id)).toEqual([]);
    for (const s of c.stores) expect(await ladderNames(s.id)).toEqual(SHIPPED);
  });

  it("refuses, in order: a regional manager, a bad name, an unknown place, the cap", async () => {
    const c = await makeWideCompany("wa-order", 1);
    expect(await addWideRole(c.company.id, c.manager, educator)).toEqual({ status: "forbidden" });
    expect(await addWideRole(c.company.id, c.owner, { ...educator, name: "   " })).toEqual({ status: "empty-name" });
    expect(await addWideRole(c.company.id, c.owner, { ...educator, name: "x".repeat(41) })).toEqual({ status: "long-name" });
    expect(await addWideRole(c.company.id, c.owner, { ...educator, below: { kind: "company", id: "nope" } })).toEqual({ status: "gone" });
    expect(await definitionsOf(c.company.id)).toEqual([]);
    for (let i = 0; i < WIDE_ROLE_CAP; i++) await db.insert(companyWideRoles).values({ companyId: c.company.id, name: `R${i}`, rank: 600 + i, switches: ["view"] });
    expect(await addWideRole(c.company.id, c.owner, educator)).toEqual({ status: "full" });
  });

  it("lets a corporate admin add, and refuses someone who lost the role between the page and the write", async () => {
    const c = await makeWideCompany("wa-ca", 1);
    expect(await addWideRole(c.company.id, c.admin, educator)).toMatchObject({ status: "added" });
    const stranger = { userId: c.manager.userId, name: "Reese", role: "corporate_admin" } as const;
    expect(await addWideRole(c.company.id, stranger, { ...educator, name: "Other" })).toEqual({ status: "forbidden" });
  });

  it("touches no store of another company, even one with a role of the same name", async () => {
    const c = await makeWideCompany("wa-iso", 2);
    const other = await makeWideCompany("wa-iso-other", 1);
    await addCustom(other.stores[0].id, "Educator", 450, VM_WORKER);
    const before = await storeRoles(other.stores[0].id);
    expect(await addWideRole(c.company.id, c.owner, educator)).toMatchObject({ status: "added", stores: 2 });
    expect(await storeRoles(other.stores[0].id)).toEqual(before);
    expect(await storeEvents([other.stores[0].id])).toEqual([]);
    expect(await definitionsOf(other.company.id)).toEqual([]);
  });

  it("is stale when a store joined after the page was read", async () => {
    const c = await makeWideCompany("wa-stale", 2);
    const seen = await readCompanyLadder(c.company.id);
    await makeCompanyStore(c.company.id, null, "wa-stale-late");
    // What addCompanyStore does first: bump the company's stamp.
    await db.execute(sql`update companies set updated_at = clock_timestamp() where id = ${c.company.id}`);
    expect(await addWideRole(c.company.id, c.owner, educator, seen!)).toEqual({ status: "stale" });
    expect(await definitionsOf(c.company.id)).toEqual([]);
    // A fresh read goes through, copies in all three stores.
    expect(await addWideRole(c.company.id, c.owner, educator)).toMatchObject({ status: "added", stores: 3 });
  });

  it("is stale when only the company stamp moved", async () => {
    const c = await makeWideCompany("wa-stamp", 1);
    const seen = await readCompanyLadder(c.company.id);
    await db.execute(sql`update companies set updated_at = clock_timestamp() where id = ${c.company.id}`);
    expect(await addWideRole(c.company.id, c.owner, educator, seen!)).toEqual({ status: "stale" });
    expect(await db.select().from(companyWideRoles).where(eq(companyWideRoles.companyId, c.company.id))).toEqual([]);
  });
});
