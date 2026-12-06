"use server";

// Help actions on a store (spec 0.7.1 7.4): Pause, Restore, Make Store Manager. Cancel invitation is
// app/admin/people/actions.ts. Each awaits the admin guard first and answers only a status.

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";

import { makeStoreManager } from "@/lib/admin/actions-core";
import { pauseStore, restoreStore } from "@/lib/admin/actions-pause";
import { requirePlatformAdminForAction } from "@/lib/admin/guard";
import { cleanReason } from "@/lib/admin/reason";
import { actorOf, idOf, replyOf, REPLY_TEXT, type AdminReply } from "@/lib/admin/replies";
import { readStoreToDelete } from "@/lib/stores/delete";
import { confirmedDelete } from "@/lib/stores/delete-flow";
import { DELETE_TEXT, type DeleteReply } from "@/lib/stores/delete-rules";

export async function pauseStoreAction(storeId: unknown, reasonText: unknown): Promise<AdminReply> {
  const check = await requirePlatformAdminForAction();
  if (check.status === "forbidden") return { status: "forbidden" };
  const reason = cleanReason(reasonText);
  if (!reason) return { status: "invalid-reason" };
  const id = idOf(storeId);
  if (!id) return { status: "invalid" };
  return replyOf(await pauseStore(actorOf(check.admin), id, reason));
}

export async function restoreStoreAction(storeId: unknown, reasonText: unknown): Promise<AdminReply> {
  const check = await requirePlatformAdminForAction();
  if (check.status === "forbidden") return { status: "forbidden" };
  const reason = cleanReason(reasonText);
  if (!reason) return { status: "invalid-reason" };
  const id = idOf(storeId);
  if (!id) return { status: "invalid" };
  return replyOf(await restoreStore(actorOf(check.admin), id, reason));
}

export async function makeStoreManagerAction(storeId: unknown, userId: unknown, reasonText: unknown): Promise<AdminReply> {
  const check = await requirePlatformAdminForAction();
  if (check.status === "forbidden") return { status: "forbidden" };
  const reason = cleanReason(reasonText);
  if (!reason) return { status: "invalid-reason" };
  const store = idOf(storeId);
  const person = idOf(userId);
  if (!store || !person) return { status: "invalid" };
  return replyOf(await makeStoreManager(actorOf(check.admin), store, person, reason));
}

/** Deleting any store (0.8.10 spec 4.1): the admin guard (a fresh step-up), a reason and the typed name; no password. */
export async function deleteStoreAdminAction(storeId: unknown, typedName: unknown, reasonText: unknown): Promise<DeleteReply> {
  const check = await requirePlatformAdminForAction();
  if (check.status === "forbidden") return { status: "refused", message: REPLY_TEXT.forbidden.message };
  const reason = cleanReason(reasonText);
  if (!reason) return { status: "refused", message: REPLY_TEXT["invalid-reason"].message };
  const id = idOf(storeId);
  if (!id) return { status: "refused", message: DELETE_TEXT.gone };
  // Any store: the admin deletes it whichever company it is in, as it is when they confirm.
  const seen = await readStoreToDelete(id);
  if (!seen) return { status: "refused", message: DELETE_TEXT.gone };
  const reply = await confirmedDelete({ storeId: id, via: "admin", actor: actorOf(check.admin), expectCompanyId: seen.companyId, typedName, reason, headers: await headers() });
  if (reply.status === "deleted") revalidatePath("/admin/stores");
  return reply;
}
