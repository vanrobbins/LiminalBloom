"use server";

// Public share links (0.7.6 spec §4.1): publishers make, list and turn off links to one planogram. The store comes
// from the session, never the request (CODESTYLE rule 8). The secret is returned once, when the link is made; the
// full address is built in the browser from it (NEXT_PUBLIC_SHARE_ORIGIN, else the app's own origin).

import { z } from "zod";

import { requireSwitchForAction } from "@/lib/current-member";
import { LINK_DAYS, makeShareLink, shareLinks, turnOffShareLink, type LinkDays } from "@/lib/share/links";
import { CAP_TEXT, type ShareLinkView } from "@/lib/share/words";

export type MakeShareReply =
  | { status: "made"; id: string; token: string; expiresAt: string }
  | { status: "planogram-cap" | "store-cap" | "not-published" | "refused" | "forbidden"; message: string };
export type TurnOffReply = { status: "off" | "already" | "missing" } | { status: "refused" | "forbidden"; message: string };
export type ListReply = { status: "ok"; links: ShareLinkView[] } | { status: "refused" | "forbidden"; message: string };

const NOT_ALLOWED = "Your role can't make public links.";
const RELOAD = "Couldn't do that. Reload and try again.";
const idInput = z.uuid();
const daysInput = z.union(LINK_DAYS.map((d) => z.literal(d)) as [z.ZodLiteral<1>, z.ZodLiteral<7>, z.ZodLiteral<30>]);

export async function makeShareLinkAction(planogramId: string, days: number): Promise<MakeShareReply> {
  const check = await requireSwitchForAction("planograms.publish");
  if (check.status === "forbidden") return { status: "forbidden", message: NOT_ALLOWED };
  const { activeStoreId, user } = check.member;
  const id = idInput.safeParse(planogramId);
  const length = daysInput.safeParse(days);
  if (!id.success || !length.success) return { status: "refused", message: RELOAD };
  const result = await makeShareLink(activeStoreId, id.data, { by: { id: user.id, name: user.name || "a teammate" }, days: length.data as LinkDays });
  if (result.status === "made") return { status: "made", id: result.link.id, token: result.link.token, expiresAt: result.link.expiresAt.toISOString() };
  return { status: result.status, message: CAP_TEXT[result.status] };
}

export async function turnOffShareLinkAction(linkId: string): Promise<TurnOffReply> {
  const check = await requireSwitchForAction("planograms.publish");
  if (check.status === "forbidden") return { status: "forbidden", message: NOT_ALLOWED };
  const { activeStoreId, user } = check.member;
  const id = idInput.safeParse(linkId);
  if (!id.success) return { status: "refused", message: RELOAD };
  return { status: await turnOffShareLink(activeStoreId, id.data, user.name || user.email) };
}

export async function shareLinksAction(planogramId: string): Promise<ListReply> {
  const check = await requireSwitchForAction("planograms.publish");
  if (check.status === "forbidden") return { status: "forbidden", message: NOT_ALLOWED };
  const id = idInput.safeParse(planogramId);
  if (!id.success) return { status: "refused", message: RELOAD };
  const rows = await shareLinks(check.member.activeStoreId, id.data);
  return {
    status: "ok",
    links: rows.map((r) => ({
      id: r.id,
      createdByName: r.createdByName,
      expiresAt: r.expiresAt.toISOString(),
      turnedOffAt: r.turnedOffAt?.toISOString() ?? null,
      turnedOffByName: r.turnedOffByName,
      openCount: r.openCount,
      active: r.active,
    })),
  };
}
