// Auto-Build's Build through the real `callAi` and the real Anthropic adapter, with a fake `fetch` (0.8.8 spec §8): the request log, the daily limit.

import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { db } from "@/db";
import { aiRequests } from "@/db/schema";
import { dropPeople, makePerson } from "@/lib/access/test-roles";
import { saveConnection, setDailyCap } from "@/lib/ai/connection";
import { dropStores, makeStore, seedStoreFixtures } from "@/lib/products/test-stores";
import { createStoreKey } from "@/lib/store-keys";

import { buildProposal } from "./auto-build/build";
import { addProduct } from "./test-planograms";

const fetchMock = vi.hoisted(() => vi.fn());
vi.mock("@/lib/ai/fake-fetch", () => ({ aiFetch: () => fetchMock }));

afterAll(async () => {
  await dropStores();
  await dropPeople();
});
beforeEach(() => {
  vi.stubEnv("AI_ENABLED", "1");
  fetchMock.mockReset();
});

const KEY = "sk-ant-api03-SECRETSECRETSECRET-wxyz";
const answer = (text: string) => new Response(JSON.stringify({ content: [{ type: "text", text }], stop_reason: "end_turn", usage: { input_tokens: 120, output_tokens: 30 } }), { status: 200 });

describe("autoBuild through callAi", () => {
  it("logs one auto_build row with tokens per Build, then stops a capped person without a request", async () => {
    const storeId = await makeStore("auto-build-ai");
    await createStoreKey(storeId);
    const person = await makePerson(storeId, null);
    const actor = { storeId, userId: person.userId, name: "Jo" };
    await saveConnection(actor, { provider: "anthropic", key: KEY, model: "claude-sonnet-5-5", expectedVersion: 0 });
    await setDailyCap(actor, 1, null, 1);
    const f = await seedStoreFixtures(storeId);
    const other = await addProduct(storeId, f.categoryId, "Pocket Tee");
    fetchMock.mockImplementation(async () => answer('```json\n{"placements":[{"p":"p1","f":"f1","pres":"folded","col":2,"row":0,"pieces":2}],"note":"Placed."}\n```'));

    const input = { faceIds: [f.faceId], productIds: [other], mode: "fill" as const, guidance: "Anything" };
    const who = { userId: person.userId, name: "Jo", canConnect: false };
    const out = await buildProposal(storeId, who, f.fixtureId, input);
    expect(out).toMatchObject({ status: "proposal" });
    if (out.status === "proposal") expect(out.proposal.placements).toMatchObject([{ productId: other, col: 2, row: 0, colSpan: expect.any(Number) }]);
    const rows = await db.select().from(aiRequests).where(eq(aiRequests.storeId, storeId));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ purpose: "auto_build", outcome: "ok", tokensIn: 120, tokensOut: 30 });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const again = await buildProposal(storeId, who, f.fixtureId, input);
    expect(again).toMatchObject({ status: "failed", reason: "capped", message: "You've used today's 1 AI requests. More tomorrow." });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  }, 30_000);
});
