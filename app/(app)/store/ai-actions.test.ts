// The real AI actions with the real current-member and resolveAccess against the dev database. Only Better Auth's session is stood
// in for, and the provider is the e2e fake fetch (E2E=1). Every reply is checked for the key.

import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  redirect: vi.fn((path: string) => {
    throw new Error(`redirect:${path}`);
  }),
}));

vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("@/lib/auth", () => ({ auth: { api: { getSession: mocks.getSession } } }));

import { TERMS_VERSION } from "@liminal-bloom/auth/terms";
import { db } from "@/db";
import { verification } from "@/db/auth-schema";
import { accessEvents, storeAiConnections } from "@/db/schema";
import { dropPeople, makePerson, makeStoreWithRoles, type StoreRoles } from "@/lib/access/test-roles";
import { readConnection } from "@/lib/ai/connection";
import { dropStores } from "@/lib/products/test-stores";
import { createStoreKey } from "@/lib/store-keys";

import { changeAiModelAction, listAiModelsAction, removeAiConnectionAction, saveAiConnectionAction, setAiDailyCapAction, testAiKeyAction } from "./ai-actions";

const GOOD = "sk-ant-fake-good-0123456789abcdef";
const BAD = "sk-ant-fake-bad-0123456789abcdef";
const BUSY = "sk-ant-fake-busy-0123456789abcdef";

afterAll(async () => {
  await dropStores();
  await dropPeople();
});

describe("AI connection actions", () => {
  let store: string;
  let roles: StoreRoles;
  let userId: string;
  const replies: unknown[] = [];

  beforeEach(async () => {
    vi.stubEnv("AI_ENABLED", "1");
    vi.stubEnv("E2E", "1");
    vi.stubEnv("VERCEL_ENV", "");
    ({ store, roles } = await makeStoreWithRoles("ai-action"));
    await createStoreKey(store);
  });

  async function signInAs(role: keyof StoreRoles | null) {
    ({ userId } = await makePerson(store, role ? roles[role] : null));
    mocks.getSession.mockResolvedValue({ user: { id: userId, name: "Van", email: `${userId}@example.com`, termsVersion: TERMS_VERSION }, session: { activeStoreId: store, activeOrganizationId: null } });
  }
  const keep = <T,>(reply: T): T => {
    replies.push(reply);
    return reply;
  };
  const events = async () => (await db.select().from(accessEvents).where(eq(accessEvents.storeId, store))).map((e) => e.event);

  afterAll(() => {
    // No reply, in any test, carried a key.
    const text = JSON.stringify(replies);
    expect(text).not.toContain("sk-ant");
    expect(text).not.toContain("0123456789abcdef");
  });

  async function connect() {
    await signInAs("store_manager");
    return keep(await saveAiConnectionAction({ provider: "anthropic", key: GOOD, model: "claude-sonnet-5-5", expectedVersion: 0 }));
  }

  it("tests a good key: the model list, Sonnet 5.5 first and chosen, and stores nothing", async () => {
    await signInAs("store_manager");
    const reply = keep(await testAiKeyAction("anthropic", `  ${GOOD}  `));
    expect(reply).toMatchObject({ status: "ok", model: "claude-sonnet-5-5" });
    expect(reply.status === "ok" && reply.models[0].id).toBe("claude-sonnet-5-5");
    expect(await readConnection(store)).toBeNull();
  });

  it("answers a bad, busy or malformed key in words", async () => {
    await signInAs("store_manager");
    expect(keep(await testAiKeyAction("anthropic", BAD))).toEqual({ status: "refused", message: "Anthropic didn't accept this key. Check it and try again." });
    expect(keep(await testAiKeyAction("anthropic", BUSY))).toEqual({ status: "refused", message: "Anthropic is busy for this key. Try again in a minute." });
    expect(keep(await testAiKeyAction("anthropic", "short"))).toEqual({ status: "refused", message: "Paste the whole key." });
    expect(keep(await testAiKeyAction("anthropic", "has a space in it 0123456789"))).toEqual({ status: "refused", message: "Paste the whole key." });
    expect(keep(await testAiKeyAction("openai", GOOD))).toEqual({ status: "refused", message: "Paste the whole key." });
  });

  it("limits tests to ten per person, then says so", async () => {
    await signInAs("store_manager");
    await db.delete(verification).where(eq(verification.id, `ai-test:${userId}`));
    for (let i = 0; i < 10; i++) expect(keep(await testAiKeyAction("anthropic", BAD))).toMatchObject({ message: expect.stringContaining("Anthropic") });
    expect(keep(await testAiKeyAction("anthropic", GOOD))).toEqual({ status: "refused", message: "Too many tests. Wait a few minutes." });
    await db.delete(verification).where(eq(verification.id, `ai-test:${userId}`));
  });

  it("counts saves against the same ten, so Save is not a free key checker", async () => {
    await signInAs("store_manager");
    await db.delete(verification).where(eq(verification.id, `ai-test:${userId}`));
    for (let i = 0; i < 10; i++) expect(keep(await saveAiConnectionAction({ provider: "anthropic", key: BAD, model: "x", expectedVersion: 0 }))).toMatchObject({ message: expect.stringContaining("Anthropic") });
    expect(keep(await saveAiConnectionAction({ provider: "anthropic", key: GOOD, model: "claude-sonnet-5-5", expectedVersion: 0 }))).toEqual({ status: "refused", message: "Too many tests. Wait a few minutes." });
    expect(await readConnection(store)).toBeNull();
    await db.delete(verification).where(eq(verification.id, `ai-test:${userId}`));
  });

  it("counts model listings and model changes against the same ten, so the stored key is not hammered", async () => {
    await signInAs("store_manager");
    await connect();
    await db.delete(verification).where(eq(verification.id, `ai-test:${userId}`));
    const tooMany = { status: "refused", message: "Too many tests. Wait a few minutes." };
    for (let i = 0; i < 5; i++) expect(keep(await listAiModelsAction())).toMatchObject({ status: "ok" });
    for (let i = 0; i < 5; i++) expect(keep(await changeAiModelAction("claude-nope", 1))).toMatchObject({ message: expect.stringContaining("isn't offered") });
    expect(keep(await listAiModelsAction())).toEqual(tooMany);
    expect(keep(await changeAiModelAction("claude-haiku-5-5", 1))).toEqual(tooMany);
    expect(await readConnection(store)).toMatchObject({ model: "claude-sonnet-5-5", version: 1 });
    await db.delete(verification).where(eq(verification.id, `ai-test:${userId}`));
  });

  it("refuses everything while AI is off, except removing and the limit", async () => {
    await signInAs("store_manager");
    vi.stubEnv("AI_ENABLED", "");
    const off = { status: "refused", message: "AI is turned off for the app right now." };
    expect(keep(await testAiKeyAction("anthropic", GOOD))).toEqual(off);
    expect(keep(await saveAiConnectionAction({ provider: "anthropic", key: GOOD, model: "claude-sonnet-5-5", expectedVersion: 0 }))).toEqual(off);
    expect(keep(await changeAiModelAction("claude-opus-5-5", 1))).toEqual(off);
    expect(await readConnection(store)).toBeNull();
  });

  it("saves, masks, logs, and re-tests: an unlisted model and a bad key save nothing", async () => {
    await signInAs("store_manager");
    expect(keep(await saveAiConnectionAction({ provider: "anthropic", key: GOOD, model: "claude-nope", expectedVersion: 0 }))).toEqual({ status: "refused", message: "That model isn't offered to this key any more. Pick another." });
    expect(keep(await saveAiConnectionAction({ provider: "anthropic", key: BAD, model: "claude-sonnet-5-5", expectedVersion: 0 }))).toMatchObject({ status: "refused" });
    expect(await readConnection(store)).toBeNull();
    expect(keep(await connect())).toEqual({ status: "saved", message: "AI connected" });
    expect(await readConnection(store)).toMatchObject({ keyLast4: "cdef", model: "claude-sonnet-5-5", version: 1, connectedByName: "Van" });
    const [row] = await db.select({ sealed: storeAiConnections.sealedKey }).from(storeAiConnections).where(eq(storeAiConnections.storeId, store));
    expect(row.sealed).not.toContain("sk-ant");
    expect(await events()).toContain("ai_connected");
  });

  it("refuses a stale save, then replaces the key on the right version", async () => {
    await connect();
    expect(keep(await saveAiConnectionAction({ provider: "anthropic", key: GOOD, model: "claude-sonnet-5-5", expectedVersion: 0 }))).toEqual({ status: "refused", message: "Someone else just changed it. The page has the latest." });
    expect(keep(await saveAiConnectionAction({ provider: "anthropic", key: GOOD, model: "claude-opus-5-5", expectedVersion: 1 }))).toMatchObject({ status: "saved" });
    expect(await readConnection(store)).toMatchObject({ model: "claude-opus-5-5", version: 2 });
    expect(await events()).toContain("ai_key_replaced");
  });

  it("changes the model with the stored key, refusing an unlisted one", async () => {
    await connect();
    expect(keep(await changeAiModelAction("claude-nope", 1))).toEqual({ status: "refused", message: "That model isn't offered to this key any more. Pick another." });
    expect(keep(await changeAiModelAction("claude-haiku-5-5", 1))).toEqual({ status: "saved", message: "Model changed" });
    expect(keep(await changeAiModelAction("claude-opus-5-5", 1))).toMatchObject({ status: "refused", message: expect.stringContaining("Someone else") });
    expect(await readConnection(store)).toMatchObject({ model: "claude-haiku-5-5", version: 2 });
    expect(await events()).toContain("ai_model_changed");
  });

  it("lists the models for the stored key and says so when nothing is connected", async () => {
    await signInAs("store_manager");
    expect(keep(await listAiModelsAction())).toEqual({ status: "refused", message: "AI isn't connected for this store yet." });
    await connect();
    const reply = keep(await listAiModelsAction());
    expect(reply).toMatchObject({ status: "ok", model: "claude-sonnet-5-5" });
    expect(reply.status === "ok" && reply.models.length).toBeGreaterThan(1);
  });

  it("sets and clears the daily limit, 1 to 500 only", async () => {
    await connect();
    expect(keep(await setAiDailyCapAction(0, 1))).toMatchObject({ status: "refused" });
    expect(keep(await setAiDailyCapAction(501, 1))).toMatchObject({ status: "refused" });
    expect(keep(await setAiDailyCapAction(20, 1))).toMatchObject({ status: "saved" });
    expect((await readConnection(store))?.dailyCap).toBe(20);
    expect(keep(await setAiDailyCapAction(null, 2))).toMatchObject({ status: "saved" });
    expect((await readConnection(store))?.dailyCap).toBeNull();
    expect(keep(await setAiDailyCapAction(5, 1))).toMatchObject({ status: "refused", message: expect.stringContaining("Someone else") });
    expect(await events()).toContain("ai_cap_changed");
  });

  it("removes the connection on the right version only", async () => {
    await connect();
    expect(keep(await removeAiConnectionAction(5))).toMatchObject({ status: "refused" });
    expect(await readConnection(store)).not.toBeNull();
    expect(keep(await removeAiConnectionAction(1))).toEqual({ status: "saved", message: "AI connection removed" });
    expect(await readConnection(store)).toBeNull();
    expect(keep(await removeAiConnectionAction(1))).toEqual({ status: "refused", message: "AI isn't connected for this store yet." });
    expect(await events()).toContain("ai_disconnected");
  });

  it.each(["assistant_manager", "vm_manager", "vm_worker", "sales_associate", null] as const)("refuses a member whose role is %s, in words, and changes nothing", async (role) => {
    await signInAs(role);
    const refused = { status: "refused", message: "Your role can't connect AI." };
    expect(keep(await testAiKeyAction("anthropic", GOOD))).toEqual(refused);
    expect(keep(await saveAiConnectionAction({ provider: "anthropic", key: GOOD, model: "claude-sonnet-5-5", expectedVersion: 0 }))).toEqual(refused);
    expect(keep(await changeAiModelAction("claude-opus-5-5", 1))).toEqual(refused);
    expect(keep(await setAiDailyCapAction(3, 1))).toEqual(refused);
    expect(keep(await removeAiConnectionAction(1))).toEqual(refused);
    expect(await readConnection(store)).toBeNull();
  });

  it("sends a signed-out visitor to sign in", async () => {
    mocks.getSession.mockResolvedValue(null);
    await expect(testAiKeyAction("anthropic", GOOD)).rejects.toThrow("redirect:/sign-in");
  });
});
