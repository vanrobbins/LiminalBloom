// npm run keys:rewrap        → development
// npm run keys:rewrap:prod   → production (Van only; asks first)
// npm run keys:rewrap:check  (:check:prod) → read-only: how many rows open with REWRAP_TO / the running MASTER_KEY; writes nothing
// Moves every store's wrapped key from the old master key to the new one (0.7.8 spec 6.1, runbook 9.1). Reads REWRAP_FROM and
// REWRAP_TO from the git-ignored .keys.rewrap. Prints counts and key fingerprints only; exits non-zero when any row failed
// (or, for a check, when any row does not open with the new key).

import { readFileSync } from "node:fs";
import { createInterface } from "node:readline/promises";

import { config } from "dotenv";

import { fingerprint, fingerprintMatches, parseArgs, parseRewrapFile, PROD_PHRASE, REWRAP_FILE, RewrapError } from "./rewrap-store-keys-args";

config({ path: ".env.local", quiet: true });

try {
  const command = parseArgs(process.argv.slice(2));
  if ("error" in command) throw new RewrapError(command.error);

  let text: string;
  try {
    text = readFileSync(REWRAP_FILE, "utf8");
  } catch {
    throw new RewrapError(`${REWRAP_FILE} not found. Put REWRAP_FROM and REWRAP_TO in it (see the runbook).`);
  }
  const keys = parseRewrapFile(text);
  if ("error" in keys) throw new RewrapError(keys.error);

  // Which keys these are, never the keys: a swapped file or a wrong MASTER_KEY shows as a different tag.
  const raw = process.env.MASTER_KEY ? Buffer.from(process.env.MASTER_KEY.trim(), "base64") : null;
  const master = raw && raw.length === 32 ? raw : null;
  console.log(`REWRAP_FROM ${fingerprint(keys.from)} · REWRAP_TO ${fingerprint(keys.to)} · running MASTER_KEY ${master ? fingerprint(master) : "not set"}`);

  if (command.prod) {
    // Before @/db is imported: the connection is made at import time.
    const url = process.env.PRODUCTION_DATABASE_URL;
    if (!url) throw new RewrapError("PRODUCTION_DATABASE_URL is not set.");
    process.env.DATABASE_URL = url;
    delete process.env.DATABASE_URL_POOLED;
    // Production is the one place a swapped .keys.rewrap does damage, and the local MASTER_KEY says nothing about it: the operator
    // names the new key by its fingerprint (printed by key:generate) and REWRAP_TO must match it.
    const prompt = createInterface({ input: process.stdin, output: process.stdout });
    let typed = command.expect;
    if (!command.check) {
      const answer = await prompt.question(`On PRODUCTION: rewrap every store key to the new master key.
Type "${PROD_PHRASE}" to go on: `);
      if (answer.trim() !== PROD_PHRASE) {
        prompt.close();
        console.log("Stopped. Nothing changed.");
        process.exit(0);
      }
    }
    typed ??= await prompt.question("Fingerprint of the NEW key (8 hex, printed by key:generate): ");
    prompt.close();
    if (!fingerprintMatches(typed, keys.to)) {
      console.error("That is not the fingerprint of REWRAP_TO. Nothing changed. Is .keys.rewrap swapped?");
      process.exit(1);
    }
  } else if (command.expect && !fingerprintMatches(command.expect, keys.to)) {
    console.error("That is not the fingerprint of REWRAP_TO. Nothing changed.");
    process.exit(1);
  }
  const where = command.prod ? "PRODUCTION" : "development";

  const { checkPasses, checkStoreKeys, checkSummary, nothingToRewrap, rewrapStoreKeys, summary } = await import("./rewrap-store-keys-run");
  if (command.check) {
    // Production: never the local MASTER_KEY (it is the dev key); the fingerprint above is the proof.
    const found = await checkStoreKeys(keys.from, keys.to, command.prod ? null : master);
    console.log(`${where} check: ${checkSummary(found)}`);
    if (!checkPasses(found)) process.exitCode = 1;
  } else {
    const before = await checkStoreKeys(keys.from, keys.to, null);
    if (nothingToRewrap(before)) {
      console.log(`${where}: nothing to rewrap (${checkSummary(before)}). If this is the first run, .keys.rewrap may be swapped.`);
      if (before.neither > 0) process.exitCode = 1;
      process.exit();
    }
    const counts = await rewrapStoreKeys(keys.from, keys.to);
    console.log(`${where}: ${summary(counts)}`);
    if (counts.failed > 0) process.exitCode = 1;
  }
} catch (error) {
  // Only our own messages: a driver's error text lists the query's values, which are wrapped keys.
  console.error(error instanceof RewrapError ? error.message : "Unexpected error. Its text is not shown, because it can hold stored keys.");
  process.exitCode = 1;
}
