"use server";

// Deleting the store from its own page (0.8.10 spec §4.1): standalone stores only, by the member whose role is the store's top role
// (the Store Manager), not by switch: `store.settings` can be handed to any role. store.settings is still the first guard (the Store
// Manager's locked switch), then the top-role read, the typed name and the password (lib/stores/delete-flow.ts).

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";

import { storeActorName } from "@/lib/access/actor-name";
import { requireSwitchForAction } from "@/lib/current-member";
import { confirmedDelete } from "@/lib/stores/delete-flow";
import { DELETE_TEXT, type DeleteReply } from "@/lib/stores/delete-rules";
import { holdsTopRole } from "@/lib/stores/top-role";

const refused = (message: string): DeleteReply => ({ status: "refused", message });

/** `storeId` is the store the card showed: if the session has since switched to another, nothing is deleted (two tabs, two stores with one name). */
export async function deleteStoreAction(storeId: unknown, typedName: unknown, password: unknown): Promise<DeleteReply> {
  const check = await requireSwitchForAction("store.settings");
  if (check.status === "forbidden") return refused(DELETE_TEXT.notAllowed);
  const { member } = check;
  const input = z.tuple([z.string().min(1).max(200), z.string().max(200), z.string().max(500)]).safeParse([storeId, typedName, password]);
  if (!input.success) return refused(DELETE_TEXT.input);
  if (input.data[0] !== member.activeStoreId) return refused(DELETE_TEXT.changed);
  const active = member.stores.find((s) => s.id === member.activeStoreId);
  if (active?.companyId) return refused(DELETE_TEXT.company);
  if (!(await holdsTopRole(member.activeStoreId, member.user.id))) return refused(DELETE_TEXT.notAllowed);
  const reply = await confirmedDelete({
    storeId: member.activeStoreId,
    via: "store",
    actor: { userId: member.user.id, name: storeActorName(member) },
    expectCompanyId: null,
    typedName: input.data[1],
    password: input.data[2],
    headers: await headers(),
  });
  if (reply.status === "deleted") revalidatePath("/", "layout");
  return reply;
}
