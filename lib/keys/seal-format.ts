// The shape of a sealed value (0.7.8 spec 5.1): "k<version>." then the base64 that lib/crypto.ts makes. The version says which of
// the store's keys opens it, so a value sealed before a rotation still opens after it. No server-only here: pure text work.

const PREFIX = /^k([1-9]\d{0,8})\.([\s\S]+)$/;

export function formatSealed(version: number, body: string): string {
  return `k${version}.${body}`;
}

/** The key version and the base64 body, or an error when the value carries no version (no unversioned values exist). */
export function parseSealed(sealed: string): { version: number; body: string } {
  const match = PREFIX.exec(sealed);
  if (!match) throw new Error("Sealed value has no key version.");
  return { version: Number(match[1]), body: match[2] };
}
