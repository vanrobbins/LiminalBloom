import { eq } from "drizzle-orm";
import { TERMS_VERSION } from "@liminal-bloom/auth/terms";
import { afterAll, describe, expect, it } from "vitest";

import { user } from "@/db/auth-schema";
import { db } from "@/db";
import { dropCompanies, makeBareAccount } from "@/lib/companies/test-companies";

import { agreeToCurrentTerms } from "./agree";

afterAll(dropCompanies);

describe("agreeToCurrentTerms", () => {
  it("writes the version and a time once; a second call changes nothing", async () => {
    const who = await makeBareAccount("agree");
    expect(await agreeToCurrentTerms(who)).toBe(true);
    const [first] = await db.select({ v: user.termsVersion, at: user.termsAcceptedAt }).from(user).where(eq(user.id, who));
    expect(first.v).toBe(TERMS_VERSION);
    expect(first.at).toBeInstanceOf(Date);
    expect(await agreeToCurrentTerms(who)).toBe(false);
    const [second] = await db.select({ at: user.termsAcceptedAt }).from(user).where(eq(user.id, who));
    expect(second.at!.getTime()).toBe(first.at!.getTime());
  });

  it("never lowers a newer version", async () => {
    const who = await makeBareAccount("agree-new");
    await db.update(user).set({ termsVersion: "2999-01-01" }).where(eq(user.id, who));
    expect(await agreeToCurrentTerms(who)).toBe(false);
    const [row] = await db.select({ v: user.termsVersion }).from(user).where(eq(user.id, who));
    expect(row.v).toBe("2999-01-01");
  });

  it("moves an old version to the current one", async () => {
    const who = await makeBareAccount("agree-old");
    await db.update(user).set({ termsVersion: "2020-01-01" }).where(eq(user.id, who));
    expect(await agreeToCurrentTerms(who)).toBe(true);
    const [row] = await db.select({ v: user.termsVersion }).from(user).where(eq(user.id, who));
    expect(row.v).toBe(TERMS_VERSION);
  });
});
