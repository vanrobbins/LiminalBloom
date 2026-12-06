// npm run stores:sweep        → development
// npm run stores:sweep:prod   → production (Van's call; asks first)
// Add --stuck (npm run stores:sweep -- --stuck) to also retry the deletions that gave up after 10 tries, with their tries reset to 0.
// Retries the images and realtime rooms of deleted stores that are not clean yet (0.8.10 spec §4.5). Prints counts only.

import { createInterface } from "node:readline/promises";

import { config } from "dotenv";

config({ path: ".env.local", quiet: true });

try {
  const args = process.argv.slice(2);
  const prod = args.includes("--prod");
  const stuck = args.includes("--stuck");
  if (prod) {
    // Before @/db is imported: the connection is made at import time.
    const { switchToProduction } = await import("./seed-demo/target");
    switchToProduction();
    const prompt = createInterface({ input: process.stdin, output: process.stdout });
    const answer = await prompt.question('On PRODUCTION: clean up deleted stores\' files and rooms.\nType "sweep" to go on: ');
    prompt.close();
    if (answer.trim() !== "sweep") {
      console.log("Stopped. Nothing changed.");
      process.exit(0);
    }
  }
  const { sweepStoreLeftovers, stuckStoreLeftovers } = await import("../lib/stores/sweep");
  const { tried, clean } = await sweepStoreLeftovers({ limit: 100, stuck });
  console.log(`${prod ? "PRODUCTION" : "development"}: ${clean} of ${tried} deleted stores are clean now; ${await stuckStoreLeftovers()} gave up after 10 tries.`);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
process.exit(process.exitCode ?? 0);
