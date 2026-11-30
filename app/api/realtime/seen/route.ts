// A hiding tab's one beacon (navigator.sendBeacon): the person was here until now, so last seen is as fresh as when they
// left. touchLastSeen keeps its own 5 minute throttle. The answer is always a bare 204, signed in or not, so a caller learns nothing.

import { PRIVATE_HEADERS } from "@/app/api/palette/guard";
import { getCurrentMember } from "@/lib/current-member";
import { touchLastSeen } from "@/lib/presence/last-seen";

import { sameOrigin } from "../same-origin";

const done = () => new Response(null, { status: 204, headers: PRIVATE_HEADERS });

export async function POST(request: Request) {
  if (!sameOrigin(request)) return done();
  const member = await getCurrentMember();
  if (member.kind !== "member") return done();
  await touchLastSeen(member.user.id).catch(() => {});
  return done();
}
