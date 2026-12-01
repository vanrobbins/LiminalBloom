// The realtime token route (spec 0.7.2b 2.3; Cloudflare Worker since realtime-cloudflare 2.3): one token, for one room, after the access check.
// Every refusal is the same bare 403, so a caller learns nothing about why. A POST, so it is never
// cached (01-getting-started/15-route-handlers.md); the answer is per person anyway.

import { z } from "zod";

import { PRIVATE_HEADERS } from "@/app/api/palette/guard";
import { can, getCurrentMember } from "@/lib/current-member";
import { personInitial } from "@/lib/initials";
import { touchLastSeen } from "@/lib/presence/last-seen";
import { parseRoom } from "@/lib/realtime/rooms";
import { issueToken } from "@/lib/realtime/server";

import { sameOrigin } from "../same-origin";
import { fixtureInReview, fixtureInStore } from "./fixture";

const body = z.object({ room: z.string().max(120) });

const refuse = () => new Response(null, { status: 403, headers: PRIVATE_HEADERS });

export async function POST(request: Request) {
  // Server actions refuse a foreign Origin; a route handler gets no such check, so do the same here.
  if (!sameOrigin(request)) return refuse();

  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return refuse();
  const room = parseRoom(parsed.data.room);
  if (!room) return refuse();

  const member = await getCurrentMember();
  if (member.kind !== "member") return refuse();
  // Switches only resolve for the active store, so a room of any other store is refused (DECISIONS 11-29).
  if (room.storeId !== member.activeStoreId || !can(member, "view")) return refuse();
  if (room.kind === "planogram" && !(await fixtureInStore(room.storeId, room.fixtureId))) return refuse();

  // A draft waiting for review is read-only for everyone; already issued tokens keep write until they expire (spec 4.2).
  const access = room.kind === "planogram" && can(member, "planograms.draft") && !(await fixtureInReview(room.storeId, room.fixtureId)) ? "write" : "read";
  const person = { userId: member.user.id, name: member.user.name, initials: personInitial(member.user.name, member.user.email) };
  const token = await issueToken(person, parsed.data.room, access);
  await touchLastSeen(member.user.id).catch(() => {});
  // A signing failure's detail never passes through: anything but a good token is a bare 502.
  if (token.status !== 200) return new Response(null, { status: 502, headers: PRIVATE_HEADERS });
  return new Response(token.body, { status: 200, headers: { ...PRIVATE_HEADERS, "Content-Type": "application/json" } });
}
