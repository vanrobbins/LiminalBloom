// Migration 0040 against the dev database: personal schedule plans and shares (0.8.4 spec §7.1, §10). Plan rows, the
// one-owner checks, the partial uniques, the plain foreign keys, owner-only plan tables, and plan_isolation next to
// store_isolation. Postgres is the thing under test. `withPlan` is E22's; the batch below is its shape.

import { eq, sql } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import { afterAll, describe, expect, it } from "vitest";

import { db } from "@/db";
import { user } from "@/db/auth-schema";
import { scheduleBlockPeople, scheduleBlocks, scheduleCategories, schedulePeople, schedulePlanShares, schedulePlans, schedules, scheduleSlots } from "@liminal-bloom/scheduler/schema";
import { dropPeople, makePerson } from "@/lib/access/test-roles";
import { dbRefusal } from "@/lib/db/test-errors";
import { withStore } from "@/lib/db/with-store";
import { dropStores, makeStore } from "@/lib/products/test-stores";

const owners: string[] = [];
afterAll(async () => {
  for (const id of owners) await db.delete(user).where(eq(user.id, id));
  await dropStores();
  await dropPeople();
});

/** What `withPlan` will do: one batch scoped to the plan, as the role row-level security applies to. */
const asPlan = (planId: string, queries: BatchItem<"pg">[]) =>
  db.batch([db.execute(sql`select set_config('app.plan_id', ${planId}, true)`), db.execute(sql`set local role app_store_user`), ...queries] as never);

let n = 0;
const day = () => `2032-01-${String(++n).padStart(2, "0")}`;
async function makePlan(label: string) {
  const { userId } = await makePerson(await makeStore(`pl-${label}`), null);
  owners.push(userId);
  const [plan] = await db.insert(schedulePlans).values({ ownerId: userId, name: label, timeZone: "America/New_York" }).returning({ id: schedulePlans.id });
  const [d] = await db.insert(schedules).values({ planId: plan.id, day: day(), createdByName: "Jo" }).returning({ id: schedules.id });
  const [sl] = await db.insert(scheduleSlots).values({ scheduleId: d.id, startsAt: 420, endsAt: 450 }).returning({ id: scheduleSlots.id });
  const [p] = await db.insert(schedulePeople).values({ scheduleId: d.id, name: "Sam", position: 0 }).returning({ id: schedulePeople.id });
  const [b] = await db.insert(scheduleBlocks).values({ scheduleId: d.id, startSlotId: sl.id, span: 1, label: "Connect" }).returning({ id: scheduleBlocks.id });
  await db.insert(scheduleBlockPeople).values({ blockId: b.id, personId: p.id });
  return { owner: userId, plan: plan.id, day: d.id, slot: sl.id, person: p.id, block: b.id };
}

describe("plans and shares", () => {
  it("keeps a plan's name 1 to 60 characters and a share's address lower-case, short, with a known role", async () => {
    const a = await makePlan("checks");
    const plan = (name: string) => db.insert(schedulePlans).values({ ownerId: a.owner, name, timeZone: "UTC" });
    expect(await dbRefusal(plan("  "))).toMatch(/"schedule_plans_name"/);
    expect(await dbRefusal(plan("x".repeat(61)))).toMatch(/"schedule_plans_name"/);
    const share = (over: Partial<typeof schedulePlanShares.$inferInsert>) => db.insert(schedulePlanShares).values({ planId: a.plan, email: "a@b.co", role: "viewer", ...over });
    expect(await dbRefusal(share({ email: "A@b.co" }))).toMatch(/"schedule_plan_shares_email"/);
    expect(await dbRefusal(share({ email: `${"x".repeat(250)}@b.co` }))).toMatch(/"schedule_plan_shares_email"/);
    expect(await dbRefusal(share({ role: "owner" }))).toMatch(/"schedule_plan_shares_role"/);
    await share({});
    expect(await dbRefusal(share({}))).toMatch(/"schedule_plan_shares_plan_id_email_pk"/);
  });

  it("takes a plan's shares and days with the plan, nulls a share's user with the account, and takes plans with the owner", async () => {
    const a = await makePlan("cascade");
    const { userId } = await makePerson(await makeStore("pl-cascade-guest"), null);
    owners.push(userId);
    await db.insert(schedulePlanShares).values({ planId: a.plan, email: "g@b.co", userId, role: "editor" });
    await db.delete(user).where(eq(user.id, userId));
    expect((await db.select().from(schedulePlanShares).where(eq(schedulePlanShares.planId, a.plan)))[0].userId).toBeNull();
    await db.delete(user).where(eq(user.id, a.owner));
    expect(await db.select().from(schedulePlans).where(eq(schedulePlans.id, a.plan))).toEqual([]);
    for (const t of [schedules, scheduleCategories]) expect(await db.select().from(t).where(eq(t.planId, a.plan))).toEqual([]);
    for (const t of [scheduleSlots, schedulePeople, scheduleBlocks]) expect(await db.select().from(t).where(eq(t.id, a.slot))).toEqual([]);
    expect(await db.select().from(scheduleBlockPeople).where(eq(scheduleBlockPeople.blockId, a.block))).toEqual([]);
  });
});

describe("one owner and the partial uniques", () => {
  it("refuses a day or colour with both a store and a plan, or neither", async () => {
    const a = await makePlan("one");
    const store = await makeStore("pl-one-store");
    expect(await dbRefusal(db.insert(schedules).values({ day: day(), createdByName: "Jo" }))).toMatch(/"schedules_one_owner"/);
    expect(await dbRefusal(db.insert(schedules).values({ storeId: store, planId: a.plan, day: day(), createdByName: "Jo" }))).toMatch(/"schedules_one_owner"/);
    expect(await dbRefusal(db.insert(scheduleCategories).values({ name: "X", hue: 1, position: 0 }))).toMatch(/"schedule_categories_one_owner"/);
    expect(await dbRefusal(db.insert(scheduleCategories).values({ storeId: store, planId: a.plan, name: "X", hue: 1, position: 0 }))).toMatch(/"schedule_categories_one_owner"/);
  });

  it("allows one day per plan date and one colour name per plan, while another plan and a store may reuse them", async () => {
    const a = await makePlan("uniq-a");
    const b = await makePlan("uniq-b");
    const [{ day: date }] = await db.select({ day: schedules.day }).from(schedules).where(eq(schedules.id, a.day));
    expect(await dbRefusal(db.insert(schedules).values({ planId: a.plan, day: date, createdByName: "Jo" }))).toMatch(/"schedules_plan_day"/);
    await db.insert(schedules).values({ planId: b.plan, day: date, createdByName: "Jo" });
    const store = await makeStore("pl-uniq-store");
    await db.insert(schedules).values({ storeId: store, day: date, createdByName: "Jo" });
    const cat = (over: Partial<typeof scheduleCategories.$inferInsert>) => db.insert(scheduleCategories).values({ planId: a.plan, name: "Set", hue: 10, position: 0, ...over });
    await cat({});
    expect(await dbRefusal(cat({ name: "SET", position: 1 }))).toMatch(/"schedule_categories_plan_name_unique"/);
    await cat({ planId: b.plan });
    await cat({ planId: null, storeId: store });
  });
});

describe("plain keys on plan rows", () => {
  it("refuses a block naming a time or colour that does not exist, and deleting a time a block starts in", async () => {
    const a = await makePlan("fk");
    const block = (over: Partial<typeof scheduleBlocks.$inferInsert>) => db.insert(scheduleBlocks).values({ scheduleId: a.day, startSlotId: a.slot, span: 1, label: "Set", ...over });
    const nowhere = "00000000-0000-4000-8000-000000000000";
    expect(await dbRefusal(block({ startSlotId: nowhere }))).toMatch(/"schedule_blocks_start_plain_fk"/);
    expect(await dbRefusal(block({ categoryId: nowhere }))).toMatch(/"schedule_blocks_category_plain_fk"/);
    expect(await dbRefusal(db.delete(scheduleSlots).where(eq(scheduleSlots.id, a.slot)))).toMatch(/"schedule_blocks_start_plain_fk"/);
    expect(await dbRefusal(db.insert(scheduleBlockPeople).values({ blockId: a.block, personId: nowhere }))).toMatch(/"schedule_block_people_person_plain_fk"/);
  });

  it("sets category_id to null when the colour goes, and takes block_people with a block or a person", async () => {
    const a = await makePlan("fk-cascade");
    const [c] = await db.insert(scheduleCategories).values({ planId: a.plan, name: "Set", hue: 10, position: 0 }).returning({ id: scheduleCategories.id });
    await db.update(scheduleBlocks).set({ categoryId: c.id }).where(eq(scheduleBlocks.id, a.block));
    await db.delete(scheduleCategories).where(eq(scheduleCategories.id, c.id));
    expect((await db.select().from(scheduleBlocks).where(eq(scheduleBlocks.id, a.block)))[0].categoryId).toBeNull();
    await db.delete(schedulePeople).where(eq(schedulePeople.id, a.person));
    expect(await db.select().from(scheduleBlockPeople).where(eq(scheduleBlockPeople.blockId, a.block))).toEqual([]);
  });
});

describe("store rows are unaffected", () => {
  it("still reads, writes and refuses across stores through withStore, and withStore sees no plan rows", async () => {
    const a = await makePlan("store-ok");
    const store = await makeStore("pl-store-ok");
    const other = await makeStore("pl-store-other");
    const [d] = await db.insert(schedules).values({ storeId: store, day: day(), createdByName: "Jo" }).returning({ id: schedules.id });
    const [sl] = await db.insert(scheduleSlots).values({ storeId: store, scheduleId: d.id, startsAt: 420, endsAt: 450 }).returning({ id: scheduleSlots.id });
    const [rows] = (await withStore(store, [db.select({ id: schedules.id }).from(schedules)] as never)) as unknown as unknown[][];
    expect((rows as { id: string }[]).map((r) => r.id)).toEqual([d.id]);
    const [slots] = (await withStore(store, [db.select({ id: scheduleSlots.id }).from(scheduleSlots)] as never)) as unknown as unknown[][];
    expect((slots as { id: string }[]).map((r) => r.id)).toEqual([sl.id]);
    const refused = /row-level security/;
    expect(await dbRefusal(withStore(other, [db.insert(schedules).values({ storeId: store, day: day(), createdByName: "Jo" })]))).toMatch(refused);
    expect(await dbRefusal(withStore(store, [db.insert(schedules).values({ planId: a.plan, day: day(), createdByName: "Jo" })]))).toMatch(refused);
  });

  it("store session can't insert a store_id-null child row (plan_isolation needs store_id null)", async () => {
    const store = await makeStore("pl-null-child");
    const [d] = await db.insert(schedules).values({ storeId: store, day: day(), createdByName: "Jo" }).returning({ id: schedules.id });
    const refused = /row-level security/;
    expect(await dbRefusal(withStore(store, [db.insert(scheduleSlots).values({ scheduleId: d.id, startsAt: 420, endsAt: 450 })]))).toMatch(refused);
    expect(await dbRefusal(withStore(store, [db.insert(schedulePeople).values({ scheduleId: d.id, name: "Sam", position: 0 })]))).toMatch(refused);
    expect(await db.select().from(scheduleSlots).where(eq(scheduleSlots.scheduleId, d.id))).toEqual([]);
  });
});

describe("owner-only plan tables", () => {
  it("is invisible and unwritable to the store role", async () => {
    const a = await makePlan("owner-only");
    const store = await makeStore("pl-owner-only");
    expect(await dbRefusal(withStore(store, [db.select().from(schedulePlans)] as never))).toMatch(/permission denied/);
    expect(await dbRefusal(withStore(store, [db.select().from(schedulePlanShares)] as never))).toMatch(/permission denied/);
    expect(await dbRefusal(asPlan(a.plan, [db.select().from(schedulePlans)]))).toMatch(/permission denied/);
    expect(await dbRefusal(asPlan(a.plan, [db.insert(schedulePlanShares).values({ planId: a.plan, email: "x@y.co", role: "viewer" })]))).toMatch(/permission denied/);
  });
});

describe("plan_isolation", () => {
  it("shows a plan its own rows on all six tables, and none of another plan's or any store's", async () => {
    const a = await makePlan("iso-a");
    const b = await makePlan("iso-b");
    const store = await makeStore("pl-iso-store");
    const [sd] = await db.insert(schedules).values({ storeId: store, day: day(), createdByName: "Jo" }).returning({ id: schedules.id });
    await db.insert(scheduleSlots).values({ storeId: store, scheduleId: sd.id, startsAt: 420, endsAt: 450 });
    for (const x of [a, b]) await db.insert(scheduleCategories).values({ planId: x.plan, name: "Set", hue: 1, position: 0 });
    const seen = (await asPlan(a.plan, [
      db.select({ id: schedules.id }).from(schedules),
      db.select({ id: scheduleCategories.planId }).from(scheduleCategories),
      db.select({ id: scheduleSlots.id }).from(scheduleSlots),
      db.select({ id: schedulePeople.id }).from(schedulePeople),
      db.select({ id: scheduleBlocks.id }).from(scheduleBlocks),
      db.select({ id: scheduleBlockPeople.blockId }).from(scheduleBlockPeople),
    ])) as unknown as { id: string }[][];
    expect(seen.slice(2).map((r) => r.map((x) => x.id))).toEqual([[a.day], [a.plan], [a.slot], [a.person], [a.block], [a.block]]);
  });

  it("probes the subquery as the app role: a child of another plan's day is invisible and cannot be written", async () => {
    const a = await makePlan("probe-a");
    const b = await makePlan("probe-b");
    const refused = /row-level security/;
    expect(await dbRefusal(asPlan(a.plan, [db.insert(scheduleSlots).values({ scheduleId: b.day, startsAt: 600, endsAt: 630 })]))).toMatch(refused);
    expect(await dbRefusal(asPlan(a.plan, [db.insert(scheduleBlockPeople).values({ blockId: b.block, personId: b.person })]))).toMatch(/row-level security|duplicate key/);
    expect(await dbRefusal(asPlan(a.plan, [db.insert(schedules).values({ planId: b.plan, day: day(), createdByName: "Jo" })]))).toMatch(refused);
    const [, , rows] = (await asPlan(a.plan, [db.update(scheduleBlocks).set({ label: "Hacked" }).where(eq(scheduleBlocks.id, b.block)).returning({ id: scheduleBlocks.id })])) as unknown as unknown[][];
    expect(rows).toEqual([]);
    expect((await db.select().from(scheduleBlocks).where(eq(scheduleBlocks.id, b.block)))[0].label).toBe("Connect");
  });

  it("writes a day's children in the same batch as the day, and a 120-day plan read uses the (plan_id, day) index", async () => {
    const a = await makePlan("batch");
    const date = day();
    await asPlan(a.plan, [
      db.insert(schedules).values({ planId: a.plan, day: date, createdByName: "Jo" }),
      db.insert(scheduleSlots).values({ scheduleId: sql`(select id from schedules where plan_id = ${a.plan} and day = ${date})` as never, startsAt: 480, endsAt: 510 }),
    ]);
    const [fresh] = await db.select({ id: schedules.id }).from(schedules).where(eq(schedules.day, date));
    expect(await db.select().from(scheduleSlots).where(eq(scheduleSlots.scheduleId, fresh.id))).toHaveLength(1);
    await db.execute(sql`insert into schedules (plan_id, day, created_by_name) select ${a.plan}, date '2033-01-01' + g, 'Jo' from generate_series(0, 119) g`);
    const out = (await db.batch([
      db.execute(sql`select set_config('app.plan_id', ${a.plan}, true)`),
      db.execute(sql`set local role app_store_user`),
      db.execute(sql`set local enable_seqscan = off`),
      db.execute(sql`explain select * from schedules where plan_id = nullif(current_setting('app.plan_id', true), '')::uuid`),
    ])) as unknown as { rows: Record<string, string>[] }[];
    expect(JSON.stringify(out[3].rows)).toContain("schedules_plan_day");
  });
});
