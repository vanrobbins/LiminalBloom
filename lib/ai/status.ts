// `aiStatusFor`: what an AI button needs to know (0.8.7 spec §4.3). Reads only non-secret columns.

import "server-only";

import { can, type Holder } from "@/lib/access/can";
import { storeTimezone } from "@/lib/store-settings";

import { readConnection } from "./connection";
import { aiEnabled } from "./enabled";
import { usedToday } from "./usage";

export type AiStatus = { state: "off" | "not_connected" | "ready" | "capped"; canConnect: boolean; usedToday: number; dailyCap: number | null; model: string | null };

export async function aiStatusFor(member: Holder & { activeStoreId: string; user: { id: string } }, now: Date = new Date()): Promise<AiStatus> {
  const canConnect = can(member, "ai.connect");
  if (!aiEnabled()) return { state: "off", canConnect, usedToday: 0, dailyCap: null, model: null };
  const connection = await readConnection(member.activeStoreId);
  if (!connection) return { state: "not_connected", canConnect, usedToday: 0, dailyCap: null, model: null };
  const used = await usedToday(member.activeStoreId, member.user.id, await storeTimezone(member.activeStoreId), now);
  const capped = connection.dailyCap !== null && used >= connection.dailyCap;
  return { state: capped ? "capped" : "ready", canConnect, usedToday: used, dailyCap: connection.dailyCap, model: connection.model };
}
