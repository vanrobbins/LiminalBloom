// Moving a company-wide role against the dev database (spec 0.7.1d 4.4): one statement re-places the copy in every
// store beside the role it passed, a store's own role between them ends up on the other side, and the whole move
// is refused when one store would break nesting.

import { sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { db } from "@/db";
import { BUILTIN_ROLES } from "@/lib/access/roles";
import { activityText } from "@/lib/access/roles-activity";
import { addCustom } from "@/lib/access/roles-test";
import type { Switch } from "@/lib/access/switches";

import { companyLog, definitionsOf, expectCopiesMatch, ladderNames, makeWideCompany, storeEvents, storeRoles, teardownWide } from "./test-wide-roles";
import { addWideRole } from "./wide-roles-add";
import { moveWideRole } from "./wide-roles-move";
import { readCompanyLadder } from "./wide-roles-read";

afterAll(teardownWide);

const VM_WORKER: Switch[] = ["view", "products.stock", "products.sale", "planograms.draft"];
const S = BUILTIN_ROLES.map((r) => r.name);
const VMW = { kind: "builtin", key: "vm_worker" } as const;
const SA = { kind: "builtin", key: "sales_associate" } as const;
const educator = { name: "Educator", below: VMW, switches: VM_WORKER };

describe("moveWideRole", { timeout: 60_000 }, () => {
  it("moves up past a built-in: the copy goes directly above it in each store, whatever the store has between", async () => {
    const c = await makeWideCompany("wm-up");
    const [plain, between, tight] = c.stores;
    await addWideRole(c.company.id, c.owner, educator);
    const [def] = await definitionsOf(c.company.id);
    // Store two: its own role between Visual Merchandising Worker and the copy. Store three: no room above the Worker.
    await addCustom(between.id, "Between", 440, VM_WORKER);
    await addCustom(tight.id, "Tight", 399, VM_WORKER);
    const out = await moveWideRole(c.company.id, c.owner, def.id, "up", VMW);
    expect(out).toEqual({ status: "moved", name: "Educator", past: "Visual Merchandising Worker", direction: "up", stores: 3 });
    expect((await definitionsOf(c.company.id))[0].rank).toBe(350);
    expect(await ladderNames(plain.id)).toEqual([S[0], S[1], S[2], "Educator", S[3], S[4]]);
    expect((await storeRoles(plain.id)).map((r) => r.rank)).toEqual([100, 200, 300, 350, 400, 500]);
    // Between was above the copy and is now below it: the one way a store's own role changes neighbours.
    expect(await ladderNames(between.id)).toEqual([S[0], S[1], S[2], "Educator", S[3], "Between", S[4]]);
    expect((await storeRoles(between.id)).find((r) => r.name === "Between")!.rank).toBe(440);
    // Tight (399) filled the gap above the Worker: the store is renumbered, order kept.
    expect(await ladderNames(tight.id)).toEqual([S[0], S[1], S[2], "Tight", "Educator", S[3], S[4]]);
    expect((await storeRoles(tight.id)).map((r) => r.rank)).toEqual([100, 200, 300, 400, 500, 600, 700]);
    await expectCopiesMatch(c.company.id, c.stores);
  });

  it("swaps with another company-wide role, then moves down past a built-in", async () => {
    const c = await makeWideCompany("wm-chain", 2);
    // Only what Sales Associate holds, so it can sit below that role.
    const light: Switch[] = ["view", "products.stock"];
    await addWideRole(c.company.id, c.owner, { ...educator, switches: light });
    const [first] = await definitionsOf(c.company.id);
    await addWideRole(c.company.id, c.owner, { name: "Trainer", below: { kind: "company", id: first.id }, switches: light });
    const trainer = (await definitionsOf(c.company.id))[1];
    expect(await moveWideRole(c.company.id, c.owner, trainer.id, "up", { kind: "company", id: first.id })).toMatchObject({ status: "moved", past: "Educator", direction: "up" });
    expect((await definitionsOf(c.company.id)).map((d) => [d.name, d.rank])).toEqual([["Trainer", 450], ["Educator", 475]]);
    for (const s of c.stores) expect(await ladderNames(s.id)).toEqual([S[0], S[1], S[2], S[3], "Trainer", "Educator", S[4]]);
    expect(await moveWideRole(c.company.id, c.owner, first.id, "down", SA)).toMatchObject({ status: "moved", past: "Sales Associate", direction: "down" });
    for (const s of c.stores) expect(await ladderNames(s.id)).toEqual([S[0], S[1], S[2], S[3], "Trainer", S[4], "Educator"]);
    await expectCopiesMatch(c.company.id, c.stores);
  });

  it("logs a company event and one store event per store, worded as Recent changes read", async () => {
    const c = await makeWideCompany("wm-log", 2);
    await addWideRole(c.company.id, c.owner, educator);
    const [def] = await definitionsOf(c.company.id);
    await moveWideRole(c.company.id, c.owner, def.id, "up", VMW);
    expect(await companyLog(c.company.id)).toEqual(["wide_role_created", "wide_role_moved"]);
    const moved = (await storeEvents(c.stores.map((s) => s.id))).filter((e) => e.event === "wide_role_moved");
    expect(moved.map((e) => e.storeId).sort()).toEqual(c.stores.map((s) => s.id).sort());
    expect(activityText(moved[0].event, moved[0].actorName, moved[0].detail, false)).toBe("Mara (Test company wm-log) moved Educator above Visual Merchandising Worker");
  });

  it("uses the name the store gave the built-in it passed", async () => {
    const c = await makeWideCompany("wm-rename", 1);
    await addWideRole(c.company.id, c.owner, educator);
    await db.execute(sql`update role_definitions set name = 'Floor Worker' where store_id = ${c.stores[0].id} and builtin = 'vm_worker'`);
    const [def] = await definitionsOf(c.company.id);
    await moveWideRole(c.company.id, c.owner, def.id, "up", VMW);
    const [event] = (await storeEvents([c.stores[0].id])).filter((e) => e.event === "wide_role_moved");
    expect(event.detail).toMatchObject({ role: "Educator", past: "Floor Worker", direction: "up" });
  });

  it("refuses the top (never above Store Manager), the bottom, an unknown role and a regional manager", async () => {
    const c = await makeWideCompany("wm-edge", 1);
    await addWideRole(c.company.id, c.owner, { name: "Deputy", below: { kind: "builtin", key: "store_manager" }, switches: [...BUILTIN_ROLES[1].switches] });
    await addWideRole(c.company.id, c.owner, { name: "Trainee", below: SA, switches: ["view"] });
    const [deputy, trainee] = await definitionsOf(c.company.id);
    const before = await storeRoles(c.stores[0].id);
    expect(await moveWideRole(c.company.id, c.owner, deputy.id, "up", { kind: "builtin", key: "store_manager" })).toEqual({ status: "top" });
    expect(await moveWideRole(c.company.id, c.owner, trainee.id, "down", SA)).toEqual({ status: "bottom" });
    expect(await moveWideRole(c.company.id, c.owner, "nope", "up", VMW)).toEqual({ status: "gone" });
    expect(await moveWideRole(c.company.id, c.manager, trainee.id, "up", SA)).toEqual({ status: "forbidden" });
    expect(await storeRoles(c.stores[0].id)).toEqual(before);
  });

  it("is stale when the neighbour is not the one the person saw, or the company changed after the read", async () => {
    const c = await makeWideCompany("wm-stale", 2);
    await addWideRole(c.company.id, c.owner, educator);
    const [def] = await definitionsOf(c.company.id);
    expect(await moveWideRole(c.company.id, c.owner, def.id, "up", SA)).toEqual({ status: "stale" });
    const seen = await readCompanyLadder(c.company.id);
    await addWideRole(c.company.id, c.owner, { name: "Trainer", below: SA, switches: ["view"] });
    expect(await moveWideRole(c.company.id, c.owner, def.id, "up", VMW, seen!)).toEqual({ status: "stale" });
    for (const s of c.stores) expect(await ladderNames(s.id)).toEqual([S[0], S[1], S[2], S[3], "Educator", S[4], "Trainer"]);
  });

  it("refuses the whole move when one store would break nesting, naming it, and writes nothing", async () => {
    const c = await makeWideCompany("wm-nest");
    await addWideRole(c.company.id, c.owner, educator);
    const [def] = await definitionsOf(c.company.id);
    // In the third store the Worker holds more than Educator, so Educator above it would hold less than a role below.
    await db.execute(sql`update role_definitions set switches = array_append(switches, 'products.edit') where store_id = ${c.stores[2].id} and builtin = 'vm_worker'`);
    const before = await Promise.all(c.stores.map((s) => storeRoles(s.id)));
    expect(await moveWideRole(c.company.id, c.owner, def.id, "up", VMW)).toMatchObject({ status: "nesting", store: c.stores[2].name });
    expect(await Promise.all(c.stores.map((s) => storeRoles(s.id)))).toEqual(before);
    expect((await definitionsOf(c.company.id))[0].rank).toBe(450);
    expect(await companyLog(c.company.id)).toEqual(["wide_role_created"]);
  });

  it("is stopped by the SQL when a store breaks nesting after the page was read", async () => {
    const c = await makeWideCompany("wm-nest-sql", 2);
    await addWideRole(c.company.id, c.owner, educator);
    const [def] = await definitionsOf(c.company.id);
    const seen = await readCompanyLadder(c.company.id);
    await db.execute(sql`update role_definitions set switches = array_append(switches, 'products.edit') where store_id = ${c.stores[1].id} and builtin = 'vm_worker'`);
    expect(await moveWideRole(c.company.id, c.owner, def.id, "up", VMW, seen!)).toEqual({ status: "stale" });
    for (const s of c.stores) expect(await ladderNames(s.id)).toEqual([S[0], S[1], S[2], S[3], "Educator", S[4]]);
  });

  it("touches no store of another company", async () => {
    const c = await makeWideCompany("wm-iso", 1);
    const other = await makeWideCompany("wm-iso-other", 1);
    await addWideRole(c.company.id, c.owner, educator);
    await addWideRole(other.company.id, other.owner, educator);
    const before = await storeRoles(other.stores[0].id);
    const [def] = await definitionsOf(c.company.id);
    await moveWideRole(c.company.id, c.owner, def.id, "up", VMW);
    expect(await storeRoles(other.stores[0].id)).toEqual(before);
    expect((await definitionsOf(other.company.id))[0].rank).toBe(450);
  });
});
