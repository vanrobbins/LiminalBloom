// A failing re-seal sweep after a committed rotation: the rotation still reports success, and the log line holds no error text.

import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it, vi } from "vitest";

import { db } from "@/db";
import { storeKeys } from "@/db/schema";
import { dropPeople, makePerson } from "@/lib/access/test-roles";
import { dropStores, makeStore } from "@/lib/products/test-stores";
import { createStoreKey } from "@/lib/store-keys";

vi.mock("./sealed", () => ({
  sweepStore: async () => {
    throw new Error("sealed value secret-detail");
  },
}));

import { rotateStoreKey } from "./rotate";

afterAll(async () => {
  await dropStores();
  await dropPeople();
});

describe("rotateStoreKey when the sweep fails", () => {
  it("still reports success, and logs without the error message", async () => {
    const store = await makeStore("rot-sweep-fails");
    await createStoreKey(store);
    const person = await makePerson(store, null);
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await rotateStoreKey(store, { userId: person.userId, name: "Jo" }, 1)).toEqual({ ok: true, version: 2 });
    expect(JSON.stringify(log.mock.calls)).not.toContain("secret-detail");
    expect(log).toHaveBeenCalled();
    log.mockRestore();
    const rows = await db.select().from(storeKeys).where(eq(storeKeys.storeId, store));
    expect(rows).toHaveLength(2);
  });
});
