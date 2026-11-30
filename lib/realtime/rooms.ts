// Room ids, built and read in one place. A room id carries only uuids, no names (spec 0.7.2b 2.2),
// and the token route trusts parseRoom to say which store a room belongs to before checking access.

import { z } from "zod";

const uuid = z.string().uuid();

export type ParsedRoom = { kind: "store"; storeId: string } | { kind: "planogram"; storeId: string; fixtureId: string };

export const storeRoom = (storeId: string) => `store:${storeId}`;
export const planogramRoom = (storeId: string, fixtureId: string) => `planogram:${storeId}:${fixtureId}`;

/** The room an id names, or null for anything that is not exactly one of our two shapes. */
export function parseRoom(id: string): ParsedRoom | null {
  const [kind, ...rest] = id.split(":");
  if (kind === "store" && rest.length === 1 && uuid.safeParse(rest[0]).success) return { kind, storeId: rest[0] };
  if (kind === "planogram" && rest.length === 2 && rest.every((p) => uuid.safeParse(p).success)) return { kind, storeId: rest[0], fixtureId: rest[1] };
  return null;
}
