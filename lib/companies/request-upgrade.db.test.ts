// Sending an upgrade request (0.8.10 spec §5.1, §8) against the dev database: the one statement refuses each way with the reason, and a
// store that already has a pending request (or a person who does) cannot send a second.

import { eq, sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { db } from "@/db";
import { user } from "@/db/auth-schema";
import { companyRequests } from "@/db/schema";
import { dropPeople, makePerson, makeStoreWithRoles } from "@/lib/access/test-roles";
import { storeSuspensions } from "@/db/schema";
import { dropStores } from "@/lib/products/test-stores";

import { sendUpgradeRequest, upgradeBlock } from "./request-upgrade";
import { dropCompanies, makeCompany, makeCompanyStore } from "./test-companies";

afterAll(async () => {
  await db.delete(companyRequests).where(sql`${companyRequests.companyName} like 'T-up %'`);
  await dropStores();
  await dropCompanies();
  await dropPeople();
});

async function standalone(label: string) {
  const s = await makeStoreWithRoles(label);
  const manager = await makePerson(s.store, s.roles.store_manager);
  return { ...s, manager: manager.userId };
}
const named = (id: string, name: string) => db.update(user).set({ name }).where(eq(user.id, id));

describe("sendUpgradeRequest", () => {
  it("makes an upgrade request naming the store, for its Store Manager", async () => {
    const s = await standalone("up-send");
    const out = await sendUpgradeRequest(s.manager, s.store, "  T-up   Downtown ");
    expect(out.status).toBe("done");
    const [row] = await db.select().from(companyRequests).where(eq(companyRequests.requesterId, s.manager));
    expect(row).toMatchObject({ kind: "upgrade", storeId: s.store, status: "pending", companyName: "T-up Downtown" });
    expect(row.storeName).toContain("Test store");
  });

  it("refuses a bad name, a store that is gone, a company store, and someone who is not its top role", async () => {
    const s = await standalone("up-refuse");
    expect(await sendUpgradeRequest(s.manager, s.store, "x")).toEqual({ status: "invalid-name" });
    expect(await sendUpgradeRequest(s.manager, "no_such_store", "T-up Name")).toEqual({ status: "refused", reason: "store-gone" });
    const assistant = await makePerson(s.store, s.roles.assistant_manager);
    expect(await sendUpgradeRequest(assistant.userId, s.store, "T-up Name")).toEqual({ status: "refused", reason: "not-top" });
    const owner = await makePerson((await makeStoreWithRoles("up-co-owner")).store, null);
    const company = await makeCompany("up-co", owner.userId);
    const inCompany = await makeCompanyStore(company.id, null, "up-co-store");
    const sm = await makePerson(inCompany.store, inCompany.roles.store_manager);
    expect(await sendUpgradeRequest(sm.userId, inCompany.store, "T-up Name")).toEqual({ status: "refused", reason: "store-gone" });
    expect(await db.select().from(companyRequests).where(eq(companyRequests.storeId, s.store))).toEqual([]);
  });

  it("refuses someone who already owns a company", async () => {
    const s = await standalone("up-owner");
    await makeCompany("up-owns", s.manager);
    expect(await sendUpgradeRequest(s.manager, s.store, "T-up Name")).toEqual({ status: "refused", reason: "owner" });
  });

  it("refuses while another member is in another company, naming at most three", async () => {
    const s = await standalone("up-elsewhere");
    const owner = await makePerson((await makeStoreWithRoles("up-el-owner")).store, null);
    const company = await makeCompany("up-el", owner.userId);
    const theirStore = await makeCompanyStore(company.id, null, "up-el-store");
    const names = ["Dee Park", "Cy Park", "Bo Park", "Al Park"];
    for (const name of names) {
      const there = await makePerson(theirStore.store, theirStore.roles.sales_associate);
      await named(there.userId, name);
    }
    // The same four people, members here too (a person may belong to a standalone store and a company store).
    const members = await db.execute<{ user_id: string }>(sql`select user_id from member where organization_id = ${theirStore.store} and user_id <> ${owner.userId}`);
    for (const { user_id } of members.rows) {
      await db.execute(sql`insert into member (id, organization_id, user_id, role, role_id, created_at) select gen_random_uuid()::text, ${s.store}, ${user_id}, 'member', ${s.roles.sales_associate}, now() where not exists (select 1 from member where organization_id = ${s.store} and user_id = ${user_id})`);
    }
    const out = await sendUpgradeRequest(s.manager, s.store, "T-up Name");
    expect(out).toEqual({ status: "refused", reason: "member-elsewhere", names: ["Al Park", "Bo Park", "Cy Park"], more: 1 });
    expect(await upgradeBlock(s.manager, s.store)).toMatchObject({ reason: "member-elsewhere", more: 1 });
  });

  it("refuses a paused store, in the send and in the read the page uses, and lets it through once restored", async () => {
    const s = await standalone("up-paused");
    await db.insert(storeSuspensions).values({ storeId: s.store, reason: "Testing", suspendedByName: "Liminal Bloom" });
    expect(await sendUpgradeRequest(s.manager, s.store, "T-up Paused")).toEqual({ status: "refused", reason: "paused" });
    expect(await upgradeBlock(s.manager, s.store)).toEqual({ reason: "paused" });
    expect(await db.select().from(companyRequests).where(eq(companyRequests.requesterId, s.manager))).toEqual([]);
    await db.delete(storeSuspensions).where(eq(storeSuspensions.storeId, s.store));
    expect((await sendUpgradeRequest(s.manager, s.store, "T-up Paused")).status).toBe("done");
  });

  it("allows one waiting request per person and per store", async () => {
    const s = await standalone("up-pending");
    expect((await sendUpgradeRequest(s.manager, s.store, "T-up One")).status).toBe("done");
    expect(await sendUpgradeRequest(s.manager, s.store, "T-up Two")).toEqual({ status: "pending" });
    const second = await makePerson(s.store, s.roles.store_manager);
    expect(await sendUpgradeRequest(second.userId, s.store, "T-up Three")).toEqual({ status: "pending" });
  });
});
