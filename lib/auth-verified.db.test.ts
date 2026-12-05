// onEmailVerified (lib/auth-verified.ts): both attachments run, and one failing does not stop the other.

import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it, vi } from "vitest";

import { db } from "@/db";
import { user } from "@/db/auth-schema";
import { dropPeople } from "@/lib/access/test-roles";
import { dropCompanies, emailOf, makeBareAccount } from "@/lib/companies/test-companies";
import { dropStores } from "@/lib/products/test-stores";
import { schedulePlanShares, schedulePlans } from "@liminal-bloom/scheduler/schema";

import { onEmailVerified } from "./auth-verified";

afterAll(async () => {
  await dropStores();
  await dropCompanies();
  await dropPeople();
});

describe("onEmailVerified", () => {
  it("attaches a waiting schedule share to the confirmed account", async () => {
    const owner = await makeBareAccount("av-owner");
    const guest = await makeBareAccount("av-guest");
    const email = (await emailOf(guest)).toLowerCase();
    const [plan] = await db.insert(schedulePlans).values({ ownerId: owner, name: "P", timeZone: "UTC" }).returning({ id: schedulePlans.id });
    await db.insert(schedulePlanShares).values({ planId: plan.id, email, role: "viewer" });
    await db.update(user).set({ emailVerified: true }).where(eq(user.id, guest));
    await onEmailVerified({ id: guest, email });
    expect((await db.select().from(schedulePlanShares).where(eq(schedulePlanShares.planId, plan.id)))[0].userId).toBe(guest);
  });

  it("runs every step even when one throws, and logs it", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const second = vi.fn(async () => {});
    await onEmailVerified({ id: "x", email: "x@y.co" }, [async () => Promise.reject(new Error("boom")), second]);
    expect(second).toHaveBeenCalledOnce();
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });
});
