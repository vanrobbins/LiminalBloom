// The command line and key file of scripts/rewrap-store-keys.ts, as pure functions so they test without a database:
//   npm run keys:rewrap          move every stored key from REWRAP_FROM to REWRAP_TO (development)
//   npm run keys:rewrap:prod     the same on production (asks for a typed phrase)
//   npm run keys:rewrap:check    (and :check:prod) read-only: how many rows open with REWRAP_TO and the running MASTER_KEY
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

/** `--prod` and `--check` (read-only: counts which keys open the rows, writes nothing) or nothing; anything else is refused. */
export function parseArgs(argv: readonly string[]): { prod: boolean; check: boolean } | { error: string } {
  const unknown = argv.find((a) => a !== "--prod" && a !== "--check");
  return unknown ? { error: `Unknown argument ${unknown.startsWith("--") ? unknown : "(a value)"}. The keys come from ${REWRAP_FILE}; the options are --prod and --check.` } : { prod: argv.includes("--prod"), check: argv.includes("--check") };
}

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
