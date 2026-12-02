// npm run keys:rewrap        → development
// npm run keys:rewrap:prod   → production (Van only; asks first)
// Moves every store's wrapped key from the old master key to the new one (0.7.8 spec 6.1, runbook 9.1). Reads REWRAP_FROM and
// REWRAP_TO from the git-ignored .keys.rewrap. Prints counts only; exits non-zero when any row failed.

import { readFileSync } from "node:fs";
import { createInterface } from "node:readline/promises";

import { config } from "dotenv";

import { parseArgs, parseRewrapFile, PROD_PHRASE, REWRAP_FILE } from "./rewrap-store-keys-args";

config({ path: ".env.local", quiet: true });

try {
  const command = parseArgs(process.argv.slice(2));
  if ("error" in command) throw new Error(command.error);

  let text: string;
  try {
    text = readFileSync(REWRAP_FILE, "utf8");
  } catch {
    throw new Error(`${REWRAP_FILE} not found. Put REWRAP_FROM and REWRAP_TO in it (see the runbook).`);
  }
  const keys = parseRewrapFile(text);
  if ("error" in keys) throw new Error(keys.error);

  if (command.prod) {
    // Before @/db is imported: the connection is made at import time.
    const url = process.env.PRODUCTION_DATABASE_URL;
    if (!url) throw new Error("PRODUCTION_DATABASE_URL is not set.");
    process.env.DATABASE_URL = url;
    delete process.env.DATABASE_URL_POOLED;
    const prompt = createInterface({ input: process.stdin, output: process.stdout });
    const answer = await prompt.question(`On PRODUCTION: rewrap every store key to the new master key.\nType "${PROD_PHRASE}" to go on: `);
    prompt.close();
    if (answer.trim() !== PROD_PHRASE) {
      console.log("Stopped. Nothing changed.");
      process.exit(0);
    }
  }

  const { rewrapStoreKeys, summary } = await import("./rewrap-store-keys-run");
  const counts = await rewrapStoreKeys(keys.from, keys.to);
  console.log(`${command.prod ? "PRODUCTION" : "development"}: ${summary(counts)}`);
  if (counts.failed > 0) process.exitCode = 1;
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
