// npm run keys:rekey          → development
// npm run keys:rekey:prod     → production (Van only; asks for a typed phrase and the new key's fingerprint)
// npm run keys:rekey:check    (:check:prod -- --expect <8 hex>) → read-only: how many stores are keyed under REKEY_TO
// For a LOST master key only (runbook: keys:rewrap when the old key is known). Reads REKEY_TO, the new master key, from the
// git-ignored .keys.rekey; the same value goes into MASTER_KEY on Vercel. Prints counts and fingerprints only.

import { readFileSync } from "node:fs";
import { createInterface } from "node:readline/promises";

import { config } from "dotenv";

import { fingerprint, fingerprintMatches, parseArgs, RewrapError } from "./rewrap-store-keys-args";
import { parseRekeyFile, REKEY_FILE, REKEY_PHRASE } from "./rekey-store-keys-run";

config({ path: ".env.local", quiet: true });

try {
  const command = parseArgs(process.argv.slice(2));
  if ("error" in command) throw new RewrapError(command.error.replace(".keys.rewrap", REKEY_FILE));

  let text: string;
  try {
    text = readFileSync(REKEY_FILE, "utf8");
  } catch {
    throw new RewrapError(`${REKEY_FILE} not found. Put REKEY_TO=<new master key> in it.`);
  }
  const key = parseRekeyFile(text);
  if ("error" in key) throw new RewrapError(key.error);
  console.log(`REKEY_TO ${fingerprint(key.to)}`);

  if (command.prod) {
    // Before @/db is imported: the connection is made at import time.
    const url = process.env.PRODUCTION_DATABASE_URL;
    if (!url) throw new RewrapError("PRODUCTION_DATABASE_URL is not set.");
    process.env.DATABASE_URL = url;
    delete process.env.DATABASE_URL_POOLED;
    const prompt = createInterface({ input: process.stdin, output: process.stdout });
    let typed = command.expect;
    if (!command.check) {
      const answer = await prompt.question(`On PRODUCTION: replace every store's key with a new one under REKEY_TO. Old keys are deleted.
Type "${REKEY_PHRASE}" to go on: `);
      if (answer.trim() !== REKEY_PHRASE) {
        prompt.close();
        console.log("Stopped. Nothing changed.");
        process.exit(0);
      }
    }
    typed ??= await prompt.question("Fingerprint of the NEW key (8 hex, printed by key:generate): ");
    prompt.close();
    if (!fingerprintMatches(typed, key.to)) {
      console.error("That is not the fingerprint of REKEY_TO. Nothing changed.");
      process.exit(1);
    }
  } else if (command.expect && !fingerprintMatches(command.expect, key.to)) {
    console.error("That is not the fingerprint of REKEY_TO. Nothing changed.");
    process.exit(1);
  }
  const where = command.prod ? "PRODUCTION" : "development";

  const { checkRekey, rekeyCheckSummary, rekeyStores, rekeySummary } = await import("./rekey-store-keys-run");
  if (command.check) {
    const found = await checkRekey(key.to);
    console.log(`${where} check: ${rekeyCheckSummary(found)}`);
    if (found.todo > 0) process.exitCode = 1;
  } else {
    console.log(`${where}: ${rekeySummary(await rekeyStores(key.to))}`);
  }
} catch (error) {
  // Only our own messages: a driver's error text lists the query's values, which are wrapped keys.
  console.error(error instanceof RewrapError ? error.message : "Unexpected error. Its text is not shown, because it can hold stored keys.");
  process.exitCode = 1;
}
