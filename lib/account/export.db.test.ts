// Download my data against the dev database: the shape, that only the person's own rows are in it, and that nothing secret or
// another account's id can be found in the serialized text.

import { randomUUID } from "node:crypto";

import { sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { db } from "@/db";
import { dropPeople, makePerson, makeStoreWithRoles } from "@/lib/access/test-roles";
import { dropCompanies, makeBareAccount } from "@/lib/companies/test-companies";
import { dropStores } from "@/lib/products/test-stores";

import { exportMyData } from "./export";

afterAll(async () => {
  await dropStores();
  await dropCompanies();
  await dropPeople();
});

const run = async (q: ReturnType<typeof sql>) => (await db.execute(q)).rows as Record<string, unknown>[];

async function populated() {
  const s = await makeStoreWithRoles("t0045e");
  const me = await makePerson(s.store, s.roles.sales_associate);
  const them = await makePerson(s.store, s.roles.store_manager);
  const email = (await run(sql`select email from "user" where id = ${me.userId}`))[0].email as string;
  const theirEmail = (await run(sql`select email from "user" where id = ${them.userId}`))[0].email as string;
  await db.execute(sql`insert into account (id, account_id, provider_id, user_id, password, updated_at) values (${randomUUID()}, ${me.userId}, 'credential', ${me.userId}, 'HASHED-SECRET-VALUE', now())`);
  await db.execute(sql`insert into session (id, expires_at, token, updated_at, user_id, ip_address, user_agent) values (${randomUUID()}, now() + interval '1 day', ${`SESSION-TOKEN-${randomUUID()}`}, now(), ${me.userId}, '10.1.2.3', 'TestBrowser/1')`);
  const pk = randomUUID();
  await db.execute(sql`insert into passkey (id, name, public_key, user_id, credential_id, counter, device_type, backed_up) values (${pk}, 'My laptop', 'PUBLIC-KEY-VALUE', ${me.userId}, 'cred-1', 5, 'single', false)`);
  await db.execute(sql`insert into passkey_last_used (passkey_id) values (${pk})`);
  await db.execute(sql`insert into two_factor (id, secret, backup_codes, user_id) values (${randomUUID()}, 'TOTP-SECRET-VALUE', 'BACKUP-CODES-VALUE', ${me.userId})`);
  await db.execute(sql`insert into account_settings (user_id, status, status_text) values (${me.userId}, 'away', 'lunch')`);
  // My tasks and someone else's in the same store
  await db.execute(sql`insert into tasks (store_id, title, assigned_to, assigned_to_name, created_by, created_by_name) values (${s.store}, 'Mine to do', ${me.userId}, 'Me', ${them.userId}, 'Them'), (${s.store}, 'Theirs only', ${them.userId}, 'Them', ${them.userId}, 'Them')`);
  await db.execute(sql`insert into ai_requests (store_id, user_id, person_name, provider, model, purpose, outcome, finished_at) values (${s.store}, ${me.userId}, 'Me', 'anthropic', 'm', 'test_run', 'ok', now()), (${s.store}, ${them.userId}, 'Them', 'anthropic', 'm', 'their_run', 'ok', now())`);
  const [help] = await run(sql`insert into help_requests (requester_id, kind) values (${me.userId}, 'other') returning id`);
  await db.execute(sql`insert into help_messages (request_id, author_id, author_name, body, from_admin) values (${help.id as string}, ${me.userId}, 'Me', 'hello there', false), (${help.id as string}, null, 'Liminal Bloom', 'we replied', true)`);
  // A personal schedule with a day, a person, a block, shared to someone; another person's plan shared to me
  const [plan] = await run(sql`insert into schedule_plans (owner_id, name, time_zone) values (${me.userId}, 'My week', 'America/New_York') returning id`);
  const [day] = await run(sql`insert into schedules (plan_id, day, priorities, created_by_name) values (${plan.id as string}, '2026-12-07', 'Window', 'Me') returning id`);
  const [slot] = await run(sql`insert into schedule_slots (schedule_id, starts_at, ends_at) values (${day.id as string}, 540, 600) returning id`);
  await db.execute(sql`insert into schedule_people (schedule_id, name, position) values (${day.id as string}, 'Pat Floor', 0)`);
  await db.execute(sql`insert into schedule_blocks (schedule_id, start_slot_id, span, label, whole_team) values (${day.id as string}, ${slot.id as string}, 12, 'Reset wall', true)`);
  await db.execute(sql`insert into schedule_plan_shares (plan_id, email, role) values (${plan.id as string}, 'friend@example.test', 'viewer')`);
  const [theirs] = await run(sql`insert into schedule_plans (owner_id, name, time_zone) values (${them.userId}, 'Their plan', 'America/New_York') returning id`);
  await db.execute(sql`insert into schedule_plan_shares (plan_id, email, role) values (${theirs.id as string}, ${email}, 'editor')`);
  await db.execute(sql`insert into invitation (id, organization_id, email, expires_at, inviter_id) values (${`t45e-${me.userId}`}, ${s.store}, ${email}, now() + interval '2 days', ${them.userId})`);
  await db.execute(sql`insert into company_requests (requester_id, company_name) values (${me.userId}, 'My Own Co')`);
  return { me, them, email, theirEmail, store: s.store };
}

describe("exportMyData", () => {
  it("has the documented shape with the person's own data in it", async () => {
    const p = await populated();
    const data = await exportMyData(p.me.userId);
    expect(Object.keys(data).sort()).toEqual(
      ["aiRequests", "companyRequests", "companyRoles", "exportedAt", "helpThreads", "invitations", "memberships", "personalSchedules", "profile", "sessions", "sharedWithMe", "signInMethods", "status", "tasks", "termsAcceptedAt", "termsVersion"].sort(),
    );
    expect(data.profile).toMatchObject({ email: p.email, emailConfirmed: false });
    expect(data.signInMethods).toMatchObject({ emailSignIn: true, authenticatorApp: true });
    expect((data.signInMethods as { passkeys: { name: string; lastUsed: unknown }[] }).passkeys).toEqual([expect.objectContaining({ name: "My laptop", lastUsed: expect.anything() })]);
    expect(data.sessions).toEqual([expect.objectContaining({ ipAddress: "10.1.2.3", device: "TestBrowser/1" })]);
    expect(data.memberships).toEqual([expect.objectContaining({ role: "Sales Associate" })]);
    expect(data.status).toMatchObject({ status: "away", statusText: "lunch" });
    expect((data.tasks as { title: string }[]).map((t) => t.title)).toEqual(["Mine to do"]);
    expect((data.aiRequests as { purpose: string }[]).map((a) => a.purpose)).toEqual(["test_run"]);
    expect((data.helpThreads as { messages: { from: string; text: string }[] }[])[0].messages.map((m) => [m.from, m.text])).toEqual([["You", "hello there"], ["Liminal Bloom", "we replied"]]);
    const [plan] = data.personalSchedules as { name: string; days: { day: string; people: { name: string }[]; blocks: { label: string; startsAtMinute: number }[] }[]; sharedWith: { email: string }[] }[];
    expect(plan.name).toBe("My week");
    expect(plan.days[0].blocks).toEqual([expect.objectContaining({ label: "Reset wall", startsAtMinute: 540 })]);
    expect(plan.days[0].people.map((x) => x.name)).toEqual(["Pat Floor"]);
    expect(plan.sharedWith.map((x) => x.email)).toEqual(["friend@example.test"]);
    expect(data.sharedWithMe).toEqual([expect.objectContaining({ plan: "Their plan", role: "editor" })]);
    expect(data.invitations).toEqual([expect.objectContaining({ kind: "store", status: "pending" })]);
    expect(data.companyRequests).toEqual([expect.objectContaining({ kind: "new", companyName: "My Own Co", status: "pending" })]);
  });

  it("holds no secret word and no other account's id or email in the serialized text", async () => {
    const p = await populated();
    const text = JSON.stringify(await exportMyData(p.me.userId));
    for (const word of ["token", "secret", "sealed", "password", "backup", "publicKey", "counter", "HASHED-SECRET", "SESSION-TOKEN", "PUBLIC-KEY", "TOTP-SECRET", "BACKUP-CODES", "cred-1"]) {
      expect(text.toLowerCase(), word).not.toContain(word.toLowerCase());
    }
    expect(text).not.toContain(p.them.userId);
    expect(text).not.toContain(p.theirEmail);
    expect(text).not.toContain("Theirs only");
    expect(text).not.toContain("their_run");
  });
});
