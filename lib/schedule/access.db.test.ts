import { eq, sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { db } from "@/db";
import { roleDefinitions } from "@/db/schema";
import { dropPeople, makePerson } from "@/lib/access/test-roles";
import { dropStores } from "@/lib/products/test-stores";

import { canEditSchedule } from "./access";
import { checkMembers } from "./members";
import { leadStore } from "./test-schedule";

afterAll(async () => {
  await dropStores();
  await dropPeople();
});

describe("canEditSchedule", () => {
  it("is true for a VM Manager, false for a VM Worker, and false for someone in another store", async () => {
    const s = await leadStore("sa-access");
    const worker = await makePerson(s.store, s.roles.vm_worker);
    const other = await leadStore("sa-access-b");
    expect(await canEditSchedule(s.store, s.lead.id)).toBe(true);
    expect(await canEditSchedule(s.store, worker.userId)).toBe(false);
    expect(await canEditSchedule(s.store, other.lead.id)).toBe(false);
  });

  it("is read from the database each time: a removed switch is false on the next call", async () => {
    const s = await leadStore("sa-access-removed");
    expect(await canEditSchedule(s.store, s.lead.id)).toBe(true);
    await db.update(roleDefinitions).set({ switches: sql`array_remove(${roleDefinitions.switches}, 'schedule.edit')` }).where(eq(roleDefinitions.id, s.roles.vm_manager));
    expect(await canEditSchedule(s.store, s.lead.id)).toBe(false);
  });
});

describe("checkMembers", () => {
  it("answers the members among the ids with their names, and leaves out anyone else", async () => {
    const s = await leadStore("sa-members");
    const other = await leadStore("sa-members-b");
    expect(await checkMembers(s.store, [s.lead.id, other.lead.id, "no-such-user"])).toEqual(new Map([[s.lead.id, "Vic Lead"]]));
  });
});
