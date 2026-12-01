// The reference signer: what the Next route's server.ts does in Phase 2. Tests and the smoke script
// use it with throwaway in-memory keys; nothing here is ever printed or saved.

import { fromBase64, toBase64url } from "../src/base64url";

const encoder = new TextEncoder();

export async function importPrivate(pkcs8Base64: string): Promise<CryptoKey> {
  return crypto.subtle.importKey("pkcs8", fromBase64(pkcs8Base64), { name: "Ed25519" }, false, ["sign"]);
}

export async function signToken(claims: object, key: CryptoKey, header: object = { alg: "EdDSA", typ: "JWT" }): Promise<string> {
  const head = toBase64url(encoder.encode(JSON.stringify(header)));
  const body = toBase64url(encoder.encode(JSON.stringify(claims)));
  const sig = new Uint8Array(await crypto.subtle.sign({ name: "Ed25519" }, key, encoder.encode(`${head}.${body}`)));
  return `${head}.${body}.${toBase64url(sig)}`;
}

/** A fresh pair as base64 text, the form the key script prints. */
export async function makeKeyPair(): Promise<{ publicKey: string; privateKey: string }> {
  const pair = (await crypto.subtle.generateKey({ name: "Ed25519" }, true, ["sign", "verify"])) as CryptoKeyPair;
  const b64 = (buf: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(buf)));
  return {
    publicKey: b64((await crypto.subtle.exportKey("spki", pair.publicKey)) as ArrayBuffer),
    privateKey: b64((await crypto.subtle.exportKey("pkcs8", pair.privateKey)) as ArrayBuffer),
  };
}
