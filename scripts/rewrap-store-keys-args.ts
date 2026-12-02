// The command line and key file of scripts/rewrap-store-keys.ts, as pure functions so they test without a database:
//   npm run keys:rewrap          move every stored key from REWRAP_FROM to REWRAP_TO (development)
//   npm run keys:rewrap:prod     the same on production (asks for a typed phrase and the new key's fingerprint from key:generate)
//   npm run keys:rewrap:check    read-only: how many rows open with REWRAP_TO and the running MASTER_KEY
//   npm run keys:rewrap:check:prod -- --expect <8 hex>   the same on production, without the local MASTER_KEY: passes only if every row opens with REWRAP_TO and its fingerprint is the expected one
// The two master keys are read from the git-ignored file `.keys.rewrap` (REWRAP_FROM=..., REWRAP_TO=...), never from arguments,
// so they stay out of shell history. Messages name the variable, never a value.

import { createHash } from "node:crypto";

import { parse } from "dotenv";

export const REWRAP_FILE = ".keys.rewrap";
export const PROD_PHRASE = "rewrap production keys";

/** An error whose message is safe to print: it never carries a key, a wrapped key or a query's values. The script prints no other error's message. */
export class RewrapError extends Error {}

/** A short, non-reversible tag of a key (first 8 hex of its SHA-256), so a swapped or wrong key shows without printing the key. */
export const fingerprint = (key: Buffer) => createHash("sha256").update(key).digest("hex").slice(0, 8);

export type Command = { prod: boolean; check: boolean; expect?: string };

/** `--prod`, `--check` (read-only) and `--expect <8 hex>` (the new key's fingerprint, as key:generate prints it); anything else is refused without echoing it. */
export function parseArgs(argv: readonly string[]): Command | { error: string } {
  const command: Command = { prod: false, check: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--prod") command.prod = true;
    else if (a === "--check") command.check = true;
    else if (a === "--expect" || a.startsWith("--expect=")) {
      const value = a === "--expect" ? argv[++i] : a.slice("--expect=".length);
      if (!value || !/^[0-9a-f]{8}$/i.test(value)) return { error: "--expect needs the 8 hex characters key:generate printed for the new key." };
      command.expect = value.toLowerCase();
    } else return { error: `Unknown option. The keys come from ${REWRAP_FILE}; the options are --prod, --check and --expect <8 hex>.` };
  }
  return command;
}

/** Whether what the operator typed is the new key's fingerprint (case and spaces do not matter). */
export const fingerprintMatches = (typed: string | undefined, key: Buffer) => typed !== undefined && typed.trim().toLowerCase() === fingerprint(key);

function keyOf(name: string, value: string | undefined): Buffer | { error: string } {
  if (!value?.trim()) return { error: `${REWRAP_FILE} has no ${name}.` };
  const key = Buffer.from(value.trim(), "base64");
  return key.length === 32 ? key : { error: `${name} must be 32 bytes, base64 encoded; got ${key.length}.` };
}

/** Both keys from the file's text, or the one-line reason there are not. */
export function parseRewrapFile(text: string): { from: Buffer; to: Buffer } | { error: string } {
  const values = parse(text);
  const from = keyOf("REWRAP_FROM", values.REWRAP_FROM);
  if ("error" in from) return from;
  const to = keyOf("REWRAP_TO", values.REWRAP_TO);
  if ("error" in to) return to;
  if (from.equals(to)) return { error: "REWRAP_FROM and REWRAP_TO are the same key." };
  return { from, to };
}
