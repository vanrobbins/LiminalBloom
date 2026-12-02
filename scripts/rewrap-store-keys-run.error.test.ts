// A failing query must not leak its values (wrapped keys) through the error the script prints (review L4).

import { describe, expect, it, vi } from "vitest";

import { encrypt, generateKey } from "@/lib/crypto";

const FROM = generateKey();
const WRAPPED = encrypt("raw", FROM, "s1");
const rows = [{ id: "r", storeId: "s1", wrappedKey: WRAPPED }];
const leaky = () => Promise.reject(new Error(`Failed query: update "store_keys" set "wrapped_key" = $1\nparams: ${WRAPPED}`));

vi.mock("@/db", () => ({
  db: {
    select: () => ({ from: () => ({ where: () => Promise.resolve(rows) }) }),
    update: () => ({ set: () => ({ where: () => ({ returning: leaky }) }) }),
  },
}));

import { RewrapError } from "./rewrap-store-keys-args";
import { rewrapStoreKeys } from "./rewrap-store-keys-run";

describe("rewrapStoreKeys failures", () => {
  it("rejects with a RewrapError that carries no wrapped key", async () => {
    const error = await rewrapStoreKeys(FROM, generateKey()).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(RewrapError);
    expect((error as Error).message).not.toContain(WRAPPED);
    expect((error as Error).message).not.toContain("params");
  });
});
