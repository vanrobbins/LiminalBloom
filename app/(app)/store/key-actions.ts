"use server";

// Rotating the store's encryption key (0.7.8 spec 5.3). The store is the session's active store (CODESTYLE rule 8), never a requested
// one; who may is the store.settings switch, held back on the Store Manager's behalf like the other store settings.

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { storeActorName } from "@/lib/access/actor-name";
import { requireSwitchForAction } from "@/lib/current-member";
import { rotateStoreKey } from "@/lib/keys/rotate";

export type RotateReply = { status: "saved" | "refused"; message: string };

const NOT_ALLOWED = "Your role can't change store settings.";

export async function rotateStoreKeyAction(expectedVersion: unknown): Promise<RotateReply> {
  const check = await requireSwitchForAction("store.settings");
  if (check.status === "forbidden") return { status: "refused", message: NOT_ALLOWED };
  const version = z.int().min(1).safeParse(expectedVersion);
  if (!version.success) return { status: "refused", message: "Reload the page and try again." };
  const { user, activeStoreId } = check.member;
  const outcome = await rotateStoreKey(activeStoreId, { userId: user.id, name: storeActorName(check.member) }, version.data);
  if (!outcome.ok) {
    return {
      status: "refused",
      message: outcome.reason === "stale" ? "Someone else just rotated it. The page has the new version." : "This store has no encryption key to rotate.",
    };
  }
  revalidatePath("/store");
  return { status: "saved", message: "Key rotated" };
}
