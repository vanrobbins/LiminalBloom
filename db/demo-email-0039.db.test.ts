// Migration 0039 against the dev database: a demo account that is a member of the demo store becomes confirmed; a look-alike
// address outside the store, or one on another domain, stays unconfirmed; a second run changes nothing (0.8.4a spec §9).
// Postgres is the thing under test.

import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { eq, inArray, sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { db } from "@/db";
import { member, organization, user } from "@/db/auth-schema";

const made = { users: [] as string[], orgs: [] as string[] };
afterAll(async () => {
  if (made.users.length) await db.delete(member).where(inArray(member.userId, made.users));
  if (made.orgs.length) await db.delete(member).where(inArray(member.organizationId, made.orgs));
  if (made.orgs.length) await db.delete(organization).where(inArray(organization.id, made.orgs));
  if (made.users.length) await db.delete(user).where(inArray(user.id, made.users));
});

const updates = () =>
  readFileSync(resolve("db/migrations/0039_demo_email_confirmed.sql"), "utf8")
    .split("--> statement-breakpoint")
    .map((s) => s.replace(/^(\s*--.*\n)+/, "").trim())
    .filter((s) => s.startsWith("UPDATE"));

async function runMigration(): Promise<number> {
  let changed = 0;
  for (const statement of updates()) {
    const result = (await db.execute(sql.raw(statement))) as unknown as { rowCount?: number | null };
    changed += result.rowCount ?? 0;
  }
  return changed;
}

// Letters only: the migration's pattern allows [a-z-] after "demo.".
const tag = () => randomLetters(8);
function randomLetters(n: number): string {
  const letters = "abcdefghijklmnopqrstuvwxyz";
  return Array.from({ length: n }, () => letters[Math.floor(Math.random() * letters.length)]).join("");
}

async function account(email: string, verified = false): Promise<string> {
  const id = `test_e39_${randomLetters(10)}`;
  await db.insert(user).values({ id, name: "Demo test", email, emailVerified: verified });
  made.users.push(id);
  return id;
}

async function store(name: string): Promise<string> {
  const id = `test_e39_${randomLetters(10)}`;
  await db.insert(organization).values({ id, name, slug: id, createdAt: new Date() });
  made.orgs.push(id);
  return id;
}

async function join(orgId: string, userId: string): Promise<void> {
  await db.insert(member).values({ id: randomUUID(), organizationId: orgId, userId, role: "member", createdAt: new Date() });
}

// The real demo account may already be in the dev database (email is unique): reuse it, else make it. Never touched beyond membership.
async function realDemo(): Promise<string> {
  const found = await db.select({ id: user.id }).from(user).where(eq(user.email, "demo@liminalbloom.app"));
  if (found[0]) return found[0].id;
  const id = await account("demo@liminalbloom.app", true);
  return id;
}

const verifiedOf = async (userId: string) => (await db.select({ v: user.emailVerified }).from(user).where(eq(user.id, userId)))[0]?.v;

describe("migration 0039: demo accounts are confirmed", () => {
  it("confirms demo-domain members of the demo store, leaves look-alikes outside it, and is idempotent", async () => {
    const t = tag();
    const demo = await store("Liminal Bloom Demo");
    const other = await store(`Not the demo ${t}`);
    await join(demo, await realDemo());

    const inStore = await account(`demo.${t}@liminalbloom.app`);
    const inStoreRole = await account(`demo.${t}-lead@liminalbloom.app`);
    const lookAlike = await account(`demo.${t}-out@liminalbloom.app`);
    const otherDomain = await account(`demo.${t}-mail@example.com`);
    const inOtherStore = await account(`demo.${t}-other@liminalbloom.app`);
    const alreadyConfirmed = await account(`demo.${t}-done@liminalbloom.app`, true);

    await join(demo, inStore);
    await join(demo, inStoreRole);
    await join(demo, otherDomain);
    await join(demo, alreadyConfirmed);
    await join(other, lookAlike);
    await join(other, inOtherStore);

    await runMigration();

    expect(await verifiedOf(inStore)).toBe(true);
    expect(await verifiedOf(inStoreRole)).toBe(true);
    expect(await verifiedOf(alreadyConfirmed)).toBe(true);
    expect(await verifiedOf(otherDomain)).toBe(false);
    expect(await verifiedOf(lookAlike)).toBe(false);
    expect(await verifiedOf(inOtherStore)).toBe(false);

    expect(await runMigration()).toBe(0);
    expect(await verifiedOf(inStore)).toBe(true);
  });
});

describe("migration 0039: a look-alike store", () => {
  it("leaves a demo-domain member of a store named Liminal Bloom Demo untouched when the real demo account is not in it", async () => {
    const t = tag();
    const fake = await store("Liminal Bloom Demo");
    const stranger = await account(`demo.${t}-fake@liminalbloom.app`);
    await join(fake, stranger);
    await runMigration();
    expect(await verifiedOf(stranger)).toBe(false);
  });
});

describe("migration 0039: the file", () => {
  it("sets the lock timeout before its data step", () => {
    const text = readFileSync(resolve("db/migrations/0039_demo_email_confirmed.sql"), "utf8");
    expect(text.indexOf("SET LOCAL lock_timeout = '5s'")).toBeGreaterThanOrEqual(0);
    expect(text.indexOf("SET LOCAL lock_timeout")).toBeLessThan(text.indexOf("UPDATE"));
  });
});
