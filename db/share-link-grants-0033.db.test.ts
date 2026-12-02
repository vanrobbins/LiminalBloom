// Migration 0033 against the dev database: the store role may update a share link's turn-off columns and nothing else
// (0.7.9 spec F-H2). Postgres is the thing under test.

import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { db } from "@/db";
import { planogramShareLinks } from "@/db/schema";
import { dbRefusal } from "@/lib/db/test-errors";
import { withStore } from "@/lib/db/with-store";
import { storeWithPlanogram } from "@/lib/planograms/test-adjustments";
import { dropStores } from "@/lib/products/test-stores";
import { turnOffShareLink } from "@/lib/share/links";
import { seedLink } from "@/lib/share/test-share";

afterAll(dropStores);

const DAY = 86_400_000;
const refused = /permission denied for table planogram_share_links/;

describe("the store role's UPDATE on planogram_share_links", () => {
  it("turns a link off", async () => {
    const s = await storeWithPlanogram("sl-grant-off");
    const { id } = await seedLink(s.store, s.planogramId);
    expect(await turnOffShareLink(s.store, id, "Jo")).toBe("off");
    const [row] = await db.select().from(planogramShareLinks).where(eq(planogramShareLinks.id, id));
    expect(row.turnedOffByName).toBe("Jo");
    expect(row.turnedOffAt).not.toBeNull();
  });

  it("refuses to change the expiry", async () => {
    const s = await storeWithPlanogram("sl-grant-expiry");
    const { id } = await seedLink(s.store, s.planogramId);
    const later = new Date(Date.now() + 30 * DAY);
    expect(await dbRefusal(withStore(s.store, [db.update(planogramShareLinks).set({ expiresAt: later }).where(eq(planogramShareLinks.id, id))]))).toMatch(refused);
  });

  it("refuses to change the token hash", async () => {
    const s = await storeWithPlanogram("sl-grant-hash");
    const { id } = await seedLink(s.store, s.planogramId);
    expect(await dbRefusal(withStore(s.store, [db.update(planogramShareLinks).set({ tokenHash: "swapped-hash" }).where(eq(planogramShareLinks.id, id))]))).toMatch(refused);
  });
});
