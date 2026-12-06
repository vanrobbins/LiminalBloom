// The reservation under load: the limit check and the pending row are one batch under an advisory lock (0.8.7 spec §5 step 3).

import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { db } from "@/db";
import { aiRequests } from "@/db/schema";
import { dropPeople, makePerson } from "@/lib/access/test-roles";
import { dropStores, makeStore } from "@/lib/products/test-stores";

import { finish, reserve } from "./log";

afterAll(async () => {
  await dropStores();
  await dropPeople();
});

const input = async (label: string, dailyCap: number | null) => {
  const storeId = await makeStore(label);
  const person = await makePerson(storeId, null);
  return { storeId, userId: person.userId, name: "Jo", provider: "anthropic" as const, model: "m", purpose: "auto_build", dailyCap, zone: "America/Los_Angeles", now: new Date() };
};

describe("reserve", () => {
  it("lets exactly the limit through when many arrive at once, for each person", async () => {
    const people = await Promise.all(Array.from({ length: 6 }, () => input("log-race", 1)));
    const out = await Promise.all(people.flatMap((i) => Array.from({ length: 12 }, () => reserve(i).then((r) => ({ who: i.userId, ...r })))));
    for (const i of people) {
      const mine = out.filter((o) => o.who === i.userId);
      expect(mine.filter((o) => o.reserved)).toHaveLength(1);
      const rows = await db.select().from(aiRequests).where(eq(aiRequests.userId, i.userId));
      expect(rows.filter((r) => r.outcome === "pending")).toHaveLength(1);
      expect(rows.filter((r) => r.outcome === "capped")).toHaveLength(11);
    }
  });

  it("never refuses without a limit, and finish closes a pending row once", async () => {
    const i = await input("log-nolimit", null);
    const out = await Promise.all(Array.from({ length: 5 }, () => reserve(i)));
    expect(out.every((o) => o.reserved)).toBe(true);
    await finish(i.storeId, out[0].id, { outcome: "ok", tokensIn: 3, tokensOut: 4 });
    await finish(i.storeId, out[0].id, { outcome: "provider_error", tokensIn: 0, tokensOut: 0 });
    const [row] = await db.select().from(aiRequests).where(eq(aiRequests.id, out[0].id));
    expect(row).toMatchObject({ outcome: "ok", tokensIn: 3, tokensOut: 4 });
  });
});
