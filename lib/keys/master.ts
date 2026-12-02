// The master key and its optional predecessor (0.7.8 spec 6.1). Wrapping always uses the current key; unwrapping tries the current
// one, then MASTER_KEY_PREVIOUS (GCM fails fast on the wrong key), so the app works on both sides of a swap while
// `npm run keys:rewrap` moves the stored keys over. The previous key is set only for the length of a rotation (spec 9.1).
// Read fresh on each use, never a module constant: that would crash anything importing this where the key is absent.

import "server-only";

import { decrypt, encrypt } from "@/lib/crypto";
import { optionalEnv, requiredEnv } from "@/lib/env";

/** A base64 key that must be 32 bytes; the message names the variable, never the value. */
export function parseMasterKey(name: string, value: string): Buffer {
  const key = Buffer.from(value, "base64");
  if (key.length !== 32) throw new Error(`${name} must be 32 bytes, base64 encoded; got ${key.length}.`);
  return key;
}

export function masterKeys(): { current: Buffer; previous?: Buffer } {
  const current = parseMasterKey("MASTER_KEY", requiredEnv("MASTER_KEY"));
  const before = optionalEnv("MASTER_KEY_PREVIOUS");
  return before === undefined ? { current } : { current, previous: parseMasterKey("MASTER_KEY_PREVIOUS", before) };
}

/** Wrap a store's raw key (base64) with the current master key, bound to the store id. */
export function wrapStoreKey(storeId: string, rawBase64: string): string {
  // The current key only: a mistyped MASTER_KEY_PREVIOUS must not break new stores (the previous key is for unwrapping).
  return encrypt(rawBase64, parseMasterKey("MASTER_KEY", requiredEnv("MASTER_KEY")), storeId);
}

/** Open a wrapped store key: the current master key first, then the previous one. The current key's error is the one thrown. */
export function unwrapStoreKey(storeId: string, wrapped: string): string {
  const { current, previous } = masterKeys();
  try {
    return decrypt(wrapped, current, storeId);
  } catch (error) {
    if (!previous) throw error;
    try {
      return decrypt(wrapped, previous, storeId);
    } catch {
      throw error;
    }
  }
}
