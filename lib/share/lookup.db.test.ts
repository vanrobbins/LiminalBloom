// The public lookup and the 5-minute touch against the dev database (0.7.6 spec §4.3, §4.4, §8).

import { eq, sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { db } from "@/db";
import { companies, planogramShareLinks, storeProfiles, storeSuspensions } from "@/db/schema";
import { dropPeople } from "@/lib/access/test-roles";
import { dropCompanies, makeCompany } from "@/lib/companies/test-companies";
import { dropStores } from "@/lib/products/test-stores";

import { lookShareLink, touchShareLink } from "./lookup";
import { endedLink, publishedWithId, seedLink } from "./test-share";

afterAll(async () => {
  await dropStores();
  await dropCompanies();
  await dropPeople();
});

const row = async (id: string) => (await db.select().from(planogramShareLinks).where(eq(planogramShareLinks.id, id)))[0];

describe("lookShareLink", () => {
  it("finds a live link and returns only what the page needs", async () => {
    const s = await publishedWithId("lk-ok");
    const link = await seedLink(s.store, s.planogramId, { createdByName: "Jo" });
    expect(await lookShareLink(link.token)).toEqual({ linkId: link.id, storeId: s.store, planogramId: s.planogramId, createdByName: "Jo", expiresAt: expect.any(Date) });
  });

  it("refuses a turned-off link", async () => {
    const s = await publishedWithId("lk-off");
    const link = await seedLink(s.store, s.planogramId, { turnedOffAt: new Date(), turnedOffByName: "Sam" });
    expect(await lookShareLink(link.token)).toBeNull();
  });

  it("refuses an ended link, and honours the clock it is given", async () => {
    const s = await publishedWithId("lk-end");
    const gone = await endedLink(s.store, s.planogramId, 10, 1);
    expect(await lookShareLink(gone.token)).toBeNull();
    const live = await seedLink(s.store, s.planogramId);
    expect(await lookShareLink(live.token, new Date(Date.now() + 8 * 86_400_000))).toBeNull();
  });

  it("refuses a suspended store, and opens again when restored", async () => {
    const s = await publishedWithId("lk-store");
    const link = await seedLink(s.store, s.planogramId);
    await db.insert(storeSuspensions).values({ storeId: s.store, reason: "db test", suspendedByName: "Test" });
    expect(await lookShareLink(link.token)).toBeNull();
    await db.delete(storeSuspensions).where(eq(storeSuspensions.storeId, s.store));
    expect(await lookShareLink(link.token)).not.toBeNull();
  });

  it("refuses a store whose company is suspended", async () => {
    const s = await publishedWithId("lk-co");
    const company = await makeCompany("lk-co");
    await db.insert(storeProfiles).values({ storeId: s.store, companyId: company.id });
    const link = await seedLink(s.store, s.planogramId);
    expect(await lookShareLink(link.token)).not.toBeNull();
    await db.update(companies).set({ suspendedAt: new Date() }).where(eq(companies.id, company.id));
    expect(await lookShareLink(link.token)).toBeNull();
  });

  it("refuses a wrong shape or an unknown secret", async () => {
    expect(await lookShareLink("short")).toBeNull();
    expect(await lookShareLink("A".repeat(44))).toBeNull();
    expect(await lookShareLink("A".repeat(43))).toBeNull();
  });
});

describe("touchShareLink", () => {
  it("writes once inside 5 minutes and again after", async () => {
    const s = await publishedWithId("lk-touch");
    const link = await seedLink(s.store, s.planogramId);
    expect(await touchShareLink(link.id)).toBe(true);
    expect(await touchShareLink(link.id)).toBe(false);
    expect(await touchShareLink(link.id)).toBe(false);
    expect(await row(link.id)).toMatchObject({ openCount: 1, lastOpenedAt: expect.any(Date) });

    await db.execute(sql`update planogram_share_links set last_opened_at = now() - interval '6 minutes' where id = ${link.id}`);
    expect(await touchShareLink(link.id)).toBe(true);
    expect((await row(link.id)).openCount).toBe(2);
    expect(await touchShareLink(link.id)).toBe(false);
  });
});
