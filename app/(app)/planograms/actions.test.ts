import { randomUUID } from "node:crypto";

import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { db } from "@/db";
import { user } from "@/db/auth-schema";
import { EVERYTHING, guardFor, memberWith } from "@/lib/access/test-guard";
import type { Member } from "@/lib/current-member";
import * as currentMember from "@/lib/current-member";
import { loadPlanogram } from "@/lib/planograms/queries";
import { sendForReview } from "@/lib/planograms/review";
import { addProduct } from "@/lib/planograms/test-planograms";
import { dropStores, makeStore, seedStoreFixtures, type StoreFixtures } from "@/lib/products/test-stores";

import { beginDraftAction, discardDraftAction, pickerSearch, previewPublishAction, publishAction, reloadDraftAction, restoreAction, saveChangeAction, startDraftAction } from "./actions";

vi.mock("@/lib/current-member");
// publishedBy is a real foreign key, so the signed-in member must be a real user row.
const VAN = { id: `test_pg_actions_${randomUUID().slice(0, 8)}`, name: "Van", email: "van@example.com" };
beforeAll(async () => {
  await db.insert(user).values({ ...VAN, email: `${VAN.id}@example.com` });
});
afterAll(async () => {
  await dropStores();
  await db.delete(user).where(eq(user.id, VAN.id));
});

describe("planogram actions", () => {
  let who: Member;
  let store: string;
  let f: StoreFixtures;
  let tee: string;

  beforeEach(async () => {
    store = await makeStore(`pg-actions-${randomUUID().slice(0, 6)}`);
    // Everything allowed: the switch rules are in actions.access.test.ts.
    who = memberWith(store, EVERYTHING.switches, VAN);
    vi.mocked(currentMember.requireSwitchForAction).mockImplementation(guardFor(() => who));
    f = await seedStoreFixtures(store);
    tee = await addProduct(store, f.categoryId, "Pocket Tee");
    await startDraftAction(f.fixtureId, null);
  });

  const add = (productId: string, col: number) =>
    saveChangeAction(f.fixtureId, { kind: "add", productId, fields: { faceId: f.faceId, presentation: "side_hung", col, row: 0, colSpan: 1, rowSpan: 3, pieceCount: 1 } });

  it("refuses malformed input without touching the draft", async () => {
    expect(await saveChangeAction(f.fixtureId, { kind: "add", productId: "nope" })).toMatchObject({ status: "refused" });
    expect(await saveChangeAction("not-a-uuid", { kind: "remove", id: randomUUID(), version: 1 })).toMatchObject({ status: "refused" });
  });

  it("begins a draft and hands it back; a second begin gets the same draft, never another (Review Focus 3)", async () => {
    // beforeEach already started one from the floor.
    const again = await beginDraftAction(f.fixtureId, null);
    expect(again.status).toBe("saved");
    if (again.status === "saved") expect(again.draft.placements.map((p) => p.productName)).toEqual(["High-Rise Pant"]);
    expect(await beginDraftAction("not-a-uuid", null)).toMatchObject({ status: "refused", draft: null });
  });

  it("begins a fresh draft from the latest version", async () => {
    const preview = await previewPublishAction(f.fixtureId);
    await publishAction(f.fixtureId, preview?.planogramVersion ?? 0, null, "");
    const reply = await beginDraftAction(f.fixtureId, (preview?.planogramVersion ?? 0) + 1);
    expect(reply.status).toBe("saved");
    if (reply.status === "saved") expect(reply.draft.placements.map((p) => p.productName)).toEqual(["High-Rise Pant"]);
  });

  it("refuses a begin from a stale version with no draft to hand back, so the device reloads", async () => {
    const preview = await previewPublishAction(f.fixtureId);
    await publishAction(f.fixtureId, preview?.planogramVersion ?? 0, null, "");
    expect(await beginDraftAction(f.fixtureId, preview?.planogramVersion ?? 0)).toEqual({ status: "refused", message: "Changed on another device", draft: null });
  });

  it("never begins a draft on another store's fixture", async () => {
    const other = await makeStore(`pg-actions-other-${randomUUID().slice(0, 6)}`);
    const theirs = await seedStoreFixtures(other, "Their Pant");
    expect(await beginDraftAction(theirs.fixtureId, null)).toMatchObject({ status: "refused", draft: null });
    who = memberWith(other, EVERYTHING.switches, VAN);
    expect(await reloadDraftAction(theirs.fixtureId)).toBeNull();
  });

  it("returns the whole draft, so each device sees the other's edits", async () => {
    await add(tee, 3); // device A
    const reply = await add(f.productId, 5); // device B
    expect(reply.status).toBe("saved");
    if (reply.status === "saved") expect(reply.draft.placements.map((p) => p.productName).sort()).toEqual(["High-Rise Pant", "High-Rise Pant", "Pocket Tee"]);
  });

  it("names the rule a refused change broke, with the current draft", async () => {
    const reply = await add(tee, 0);
    expect(reply).toMatchObject({ status: "refused", message: "Blocked by High-Rise Pant" });
    if (reply.status === "refused") expect(reply.draft?.placements).toHaveLength(1);
  });

  it("publishes with a toast message, then refuses a stale publish in words", async () => {
    const preview = await previewPublishAction(f.fixtureId);
    expect(await publishAction(f.fixtureId, preview?.planogramVersion ?? 0, null, " First ")).toEqual({ status: "saved", message: "Version 1 published" });
    expect(await publishAction(f.fixtureId, preview?.planogramVersion ?? 0, null, "")).toEqual({
      status: "refused",
      message: "Version 1 was published while you were editing — review the changes",
    });
  });

  it("restores with a message naming what was skipped", async () => {
    const preview = await previewPublishAction(f.fixtureId);
    await publishAction(f.fixtureId, preview?.planogramVersion ?? 0, null, "");
    const reply = await restoreAction(f.fixtureId, (preview?.planogramVersion ?? 0) + 1, 1);
    expect(reply).toEqual({ status: "saved", message: "Restored version 1 as a draft." });
  });

  it("answers in-review, with who and when, to a save, a discard and a restore while the draft waits", async () => {
    const preview = await previewPublishAction(f.fixtureId);
    await publishAction(f.fixtureId, preview?.planogramVersion ?? 0, null, "");
    await restoreAction(f.fixtureId, (preview?.planogramVersion ?? 0) + 1, 1);
    const version = (await loadPlanogram(store, f.fixtureId)).row?.version ?? 0;
    expect(await sendForReview(store, f.fixtureId, null, version, { id: VAN.id, name: "Jo" }, null)).toMatchObject({ status: "sent" });

    const saved = await add(tee, 4);
    expect(saved).toMatchObject({ status: "in-review", by: "Jo", message: "Sent for review by Jo. It can't change until it's reviewed or withdrawn." });
    if (saved.status === "in-review") {
      expect(new Date(saved.at).toISOString()).toBe(saved.at);
      expect(saved.draft?.placements).toBeDefined();
    }
    expect(await discardDraftAction(f.fixtureId, version)).toMatchObject({ status: "in-review", by: "Jo", message: "Withdraw it from review first." });
    expect(await restoreAction(f.fixtureId, version, 1)).toMatchObject({ status: "in-review", by: "Jo", message: "Withdraw it from review first." });
  });

  it("finds products with both footprints for the add form", async () => {
    const found = await pickerSearch("pocket tee");
    expect(found[0]).toMatchObject({ name: "Pocket Tee", footprints: { folded: { columns: 4, rows: 2 } } });
  });
});
