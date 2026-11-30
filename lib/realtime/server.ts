// Signs a room token. One of the two files (with client.ts) that may import @liveblocks/*.
// The secret key stays on the server; the token route (B3) decides who may have which access and
// this only signs it, for exactly one room.

import "server-only";

import { Liveblocks } from "@liveblocks/node";

import { requiredEnv } from "@/lib/env";

let instance: Liveblocks | null = null;

/** Created on first use, so importing this file never needs the key (builds, tests). */
function liveblocks() {
  instance ??= new Liveblocks({ secret: requiredEnv("LIVEBLOCKS_SECRET_KEY") });
  return instance;
}

/**
 * A token that lets `person` into `roomId` and nothing else. "read" still lets them publish
 * awareness (who is here); only "write" lets them change the doc.
 */
export async function issueToken(person: { userId: string; name: string; initials: string }, roomId: string, access: "read" | "write"): Promise<{ status: number; body: string }> {
  const session = liveblocks().prepareSession(person.userId, { userInfo: { name: person.name, initials: person.initials } });
  session.allow(roomId, access === "write" ? ["*:write"] : ["*:read"]);
  const { status, body } = await session.authorize();
  return { status, body };
}
