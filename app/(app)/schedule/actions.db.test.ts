// The actions against the dev database with only the guard stood in: ids from the browser are checked against the store.

import { randomUUID } from "node:crypto";

import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/current-member");

import { memberWith } from "@/lib/access/test-guard";
import { dropPeople, makePerson } from "@/lib/access/test-roles";
import * as currentMember from "@/lib/current-member";
import { dropStores } from "@/lib/products/test-stores";
import { leadStore } from "@/lib/schedule/test-schedule";

import { createDay, saveDay } from "./actions";

afterAll(async () => {
  await dropStores();
  await dropPeople();
});

beforeEach(() => vi.clearAllMocks());

describe("saveDay", () => {
  it("refuses a person who is not a member of the session's store, and saves one who is", async () => {
    const s = await leadStore("sa-act");
    const elsewhere = await leadStore("sa-act-b");
    const mate = await makePerson(s.store, s.roles.vm_worker);
    vi.mocked(currentMember.requireSwitchForAction).mockResolvedValue({ status: "ok", member: memberWith(s.store, ["view", "schedule.edit"], { id: s.lead.id, name: s.lead.name, email: "lead@example.com" }) });
    const made = await createDay({ day: "2026-12-09", blocksToo: false });
    if (!made.ok) throw new Error("no day");
    const none = { slots: { upserts: [], deletes: [] }, people: { upserts: [], deletes: [] }, blocks: { upserts: [], deletes: [] }, links: { adds: [], removes: [] } };
    const person = (userId: string) => ({ id: randomUUID(), name: "Someone", roleLabel: null, userId, arrivesAt: null, position: 0 });
    const bad = await saveDay({ dayId: made.dayId, expectedVersion: 1, ...none, people: { upserts: [person(elsewhere.lead.id)], deletes: [] } });
    expect(bad).toEqual({ ok: false, reason: "refused", message: "That person isn't in this store." });
    const good = await saveDay({ dayId: made.dayId, expectedVersion: 1, ...none, people: { upserts: [person(mate.userId)], deletes: [] } });
    expect(good).toEqual({ ok: true, version: 2 });
  });

  it("is refused by the package itself when the person's switch is gone, even if the guard let them through", async () => {
    const s = await leadStore("sa-act-canedit");
    const worker = await makePerson(s.store, s.roles.vm_worker);
    vi.mocked(currentMember.requireSwitchForAction).mockResolvedValue({ status: "ok", member: memberWith(s.store, ["view", "schedule.edit"], { id: worker.userId, name: "Wes", email: "w@example.com" }) });
    expect(await createDay({ day: "2026-12-09", blocksToo: false })).toEqual({ ok: false, reason: "forbidden" });
  });
});
