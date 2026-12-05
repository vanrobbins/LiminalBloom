// Personal schedule plans and shares (0.8.4 spec Part B §7.1-7.2) against the dev database, on the owner connection.

import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { db } from "@/db";
import { user } from "@/db/auth-schema";
import { dropPeople } from "@/lib/access/test-roles";
import { dropCompanies, emailOf, makeBareAccount } from "@/lib/companies/test-companies";
import { dropStores } from "@/lib/products/test-stores";
import { MAX_OWNED_PLANS, MAX_PLAN_SHARES } from "@liminal-bloom/scheduler/limits";
import { attachShares, changeShare, removeShare, sharePlan } from "@liminal-bloom/scheduler/plan-shares";
import { createPlan, deletePlan, leavePlan, listPlans, planAccess, renamePlan } from "@liminal-bloom/scheduler/plans";
import { schedulePlanShares, schedulePlans, schedules } from "@liminal-bloom/scheduler/schema";

const made: string[] = [];
afterAll(async () => {
  for (const id of made) await db.delete(user).where(eq(user.id, id));
  await dropStores();
  await dropCompanies();
  await dropPeople();
});

/** An account, confirmed or not, and its lower-case address. */
async function account(label: string, confirmed = true) {
  const id = await makeBareAccount(label);
  made.push(id);
  await db.update(user).set({ emailVerified: confirmed }).where(eq(user.id, id));
  return { id, email: (await emailOf(id)).toLowerCase() };
}
async function plan(owner: string, name = "Mine") {
  const r = await createPlan(db, owner, { name, timeZone: "America/New_York" });
  if (!r.ok || !r.id) throw new Error("plan not made");
  return r.id;
}
const shareRows = (planId: string) => db.select().from(schedulePlanShares).where(eq(schedulePlanShares.planId, planId));

describe("access", () => {
  it("is owner, editor, viewer or nothing", async () => {
    const [o, e, v, x] = [await account("pa-o"), await account("pa-e"), await account("pa-v"), await account("pa-x")];
    const p = await plan(o.id);
    await sharePlan(db, p, o.id, { email: e.email, role: "editor" });
    await sharePlan(db, p, o.id, { email: v.email, role: "viewer" });
    expect(await planAccess(db, p, o.id)).toBe("owner");
    expect(await planAccess(db, p, e.id)).toBe("editor");
    expect(await planAccess(db, p, v.id)).toBe("viewer");
    expect(await planAccess(db, p, x.id)).toBeNull();
    expect(await planAccess(db, "00000000-0000-4000-8000-000000000000", o.id)).toBeNull();
  });

  it("lets only the owner rename, share, change, remove and delete", async () => {
    const [o, e] = [await account("pf-o"), await account("pf-e")];
    const p = await plan(o.id);
    await sharePlan(db, p, o.id, { email: e.email, role: "editor" });
    const no = { ok: false, error: "forbidden" };
    expect(await renamePlan(db, p, e.id, { name: "X" })).toEqual(no);
    expect(await sharePlan(db, p, e.id, { email: "z@z.co", role: "viewer" })).toEqual(no);
    expect(await changeShare(db, p, e.id, { email: e.email, role: "viewer" })).toEqual(no);
    expect(await removeShare(db, p, e.id, e.email)).toEqual(no);
    expect(await deletePlan(db, p, e.id)).toEqual(no);
    expect(await planAccess(db, p, o.id)).toBe("owner");
  });
});

describe("plans", () => {
  it("lists owned and shared plans with role and day count, renames with a time zone, caps owned plans", async () => {
    const [o, g] = [await account("pl-o"), await account("pl-g")];
    const mine = await plan(o.id, "Mine");
    await db.insert(schedules).values({ planId: mine, day: "2033-01-01", createdByName: "Jo" });
    const theirs = await plan(g.id, "Theirs");
    await sharePlan(db, theirs, g.id, { email: o.email, role: "viewer" });
    const list = await listPlans(db, o.id);
    expect(list.map((r) => [r.name, r.role, r.days]).sort()).toEqual([["Mine", "owner", 1], ["Theirs", "viewer", 0]]);
    expect(await renamePlan(db, mine, o.id, { name: " New ", timeZone: "Europe/Paris" })).toEqual({ ok: true });
    const [row] = await db.select().from(schedulePlans).where(eq(schedulePlans.id, mine));
    expect([row.name, row.timeZone]).toEqual(["New", "Europe/Paris"]);
    expect(await renamePlan(db, mine, o.id, { timeZone: "Nope/Zone" })).toEqual({ ok: false, error: "invalid" });
    expect(await renamePlan(db, mine, o.id, { name: "  " })).toEqual({ ok: false, error: "invalid" });
    for (let i = 2; i <= MAX_OWNED_PLANS; i++) await plan(o.id, `P${i}`);
    expect(await createPlan(db, o.id, { name: "One more", timeZone: "UTC" })).toEqual({ ok: false, error: "limit" });
  });

  it("takes days and shares with the plan when it is deleted", async () => {
    const [o, g] = [await account("pd-o"), await account("pd-g")];
    const p = await plan(o.id);
    await db.insert(schedules).values({ planId: p, day: "2033-02-01", createdByName: "Jo" });
    await sharePlan(db, p, o.id, { email: g.email, role: "editor" });
    expect(await deletePlan(db, p, o.id)).toEqual({ ok: true });
    expect(await db.select().from(schedules).where(eq(schedules.planId, p))).toEqual([]);
    expect(await shareRows(p)).toEqual([]);
    expect(await planAccess(db, p, g.id)).toBeNull();
  });
});

describe("shares", () => {
  it("refuses yourself, a bad address or role, and a 21st person", async () => {
    const o = await account("ps-o");
    const p = await plan(o.id);
    expect(await sharePlan(db, p, o.id, { email: o.email.toUpperCase(), role: "viewer" })).toEqual({ ok: false, error: "self" });
    expect(await sharePlan(db, p, o.id, { email: "nope", role: "viewer" })).toEqual({ ok: false, error: "invalid" });
    expect(await sharePlan(db, p, o.id, { email: "a@b.co", role: "owner" })).toEqual({ ok: false, error: "invalid" });
    for (let i = 0; i < MAX_PLAN_SHARES; i++) expect(await sharePlan(db, p, o.id, { email: `ps-cap-${i}@example.test`, role: "viewer" })).toEqual({ ok: true });
    expect(await sharePlan(db, p, o.id, { email: "ps-cap-x@example.test", role: "viewer" })).toEqual({ ok: false, error: "limit" });
    // Sharing again with someone already on the list changes the role and is not a new person.
    expect(await sharePlan(db, p, o.id, { email: "ps-cap-0@example.test", role: "editor" })).toEqual({ ok: true });
    expect((await shareRows(p)).filter((s) => s.role === "editor")).toHaveLength(1);
  });

  it("answers the same for an existing and a missing account", async () => {
    const [o, g] = [await account("pe-o"), await account("pe-g")];
    const p = await plan(o.id);
    const existing = await sharePlan(db, p, o.id, { email: g.email, role: "viewer" });
    const missing = await sharePlan(db, p, o.id, { email: "pe-nobody@example.test", role: "viewer" });
    expect(existing).toEqual(missing);
    const rows = await shareRows(p);
    expect(rows.find((r) => r.email === g.email)?.userId).toBe(g.id);
    expect(rows.find((r) => r.email === "pe-nobody@example.test")?.userId).toBeNull();
  });

  it("attaches only to a confirmed account, at share time and when the address is confirmed", async () => {
    const [o, u] = [await account("pc-o"), await account("pc-u", false)];
    const p = await plan(o.id);
    await sharePlan(db, p, o.id, { email: u.email, role: "editor" });
    expect((await shareRows(p))[0].userId).toBeNull();
    expect(await planAccess(db, p, u.id)).toBeNull();
    await attachShares(db, { id: u.id });
    expect((await shareRows(p))[0].userId).toBeNull();
    await db.update(user).set({ emailVerified: true }).where(eq(user.id, u.id));
    await attachShares(db, { id: u.id });
    expect(await planAccess(db, p, u.id)).toBe("editor");
  });

  it("changes the role, and a removed or departed person loses access", async () => {
    const [o, a, b] = [await account("pr-o"), await account("pr-a"), await account("pr-b")];
    const p = await plan(o.id);
    await sharePlan(db, p, o.id, { email: a.email, role: "viewer" });
    await sharePlan(db, p, o.id, { email: b.email, role: "viewer" });
    expect(await changeShare(db, p, o.id, { email: a.email, role: "editor" })).toEqual({ ok: true });
    expect(await planAccess(db, p, a.id)).toBe("editor");
    expect(await changeShare(db, p, o.id, { email: "ghost@example.test", role: "editor" })).toEqual({ ok: false, error: "missing" });
    expect(await removeShare(db, p, o.id, a.email)).toEqual({ ok: true });
    expect(await planAccess(db, p, a.id)).toBeNull();
    expect(await leavePlan(db, p, b.id)).toEqual({ ok: true });
    expect(await planAccess(db, p, b.id)).toBeNull();
    expect(await leavePlan(db, p, o.id)).toEqual({ ok: true });
    expect(await planAccess(db, p, o.id)).toBe("owner");
  });
});
