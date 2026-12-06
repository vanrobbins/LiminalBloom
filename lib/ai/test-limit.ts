// Test-before-save is limited to 10 tests per person per 10 minutes, so the Store page is not a free key checker (0.8.7 spec §4.1 item 2).
// The mechanism is lib/guess-limit.ts with its 10-minute window and a larger count.

import "server-only";

import { guessLimit } from "@/lib/guess-limit";

export const MAX_AI_TESTS = 10;

const limit = guessLimit("ai-test", MAX_AI_TESTS);

/** Counts one test before it runs; false once this person has used their ten. */
export const claimAiTest = limit.claim;
