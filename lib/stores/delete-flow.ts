// The steps every delete path shares once its own guard has said who may (0.8.10 spec §4.2, §7): the hourly limit, the typed name
// checked against the store's real name, the password (not for an admin, whose step-up and reason come first), then deleteStore pinned to the
// company the caller saw. After commit the leftovers (images, rooms) are cleaned and the sweep runs, never blocking the answer.

import "server-only";

import { appRules } from "@liminal-bloom/services/limits";
import { after } from "next/server";

import { limiter } from "@/lib/auth";

import { checkPassword } from "./check-password";
import { deleteStore, readStoreToDelete, type DeleteActor, type DeleteVia } from "./delete";
import { DELETE_TEXT, nameMatches, type DeleteReply } from "./delete-rules";
import { cleanStoreLeftovers } from "./leftovers";
import { sweepStoreLeftovers } from "./sweep";

export type ConfirmedDelete = {
  storeId: string;
  via: DeleteVia;
  actor: DeleteActor;
  /** The company the caller saw the store in; null = standalone. */
  expectCompanyId: string | null;
  typedName: unknown;
  password?: unknown;
  /** The admin's reason; only for `via: "admin"`. */
  reason?: string;
  headers: Headers;
};

const refused = (message: string, field?: "name" | "password"): DeleteReply => ({ status: "refused", message, ...(field ? { field } : {}) });

export async function confirmedDelete(c: ConfirmedDelete): Promise<DeleteReply> {
  if (!(await limiter.limit(`store-delete:${c.actor.userId}`, appRules.storeDeleteHour)).ok) return refused(DELETE_TEXT.tooMany);
  const store = await readStoreToDelete(c.storeId);
  if (!store) return refused(DELETE_TEXT.gone);
  if (store.companyId !== c.expectCompanyId) return refused(DELETE_TEXT.changed);
  if (!nameMatches(c.typedName, store.name)) return refused(DELETE_TEXT.name, "name");
  if (c.via !== "admin") {
    if (typeof c.password !== "string" || c.password === "") return refused(DELETE_TEXT.input, "password");
    const password = await checkPassword(c.headers, c.actor.userId, c.password);
    if (password === "locked") return refused(DELETE_TEXT.locked, "password");
    if (password !== "ok") return refused(DELETE_TEXT.password, "password");
  }
  const outcome = await deleteStore(c.storeId, c.actor, c.via, { companyId: c.expectCompanyId }, c.reason);
  if (outcome.status !== "deleted") return refused(outcome.status === "gone" ? DELETE_TEXT.gone : DELETE_TEXT.changed);
  const { deletionId, name } = outcome;
  after(async () => {
    try {
      await cleanStoreLeftovers(deletionId);
      await sweepStoreLeftovers({ limit: 5, except: deletionId });
    } catch (error) {
      console.warn("Cleaning a deleted store's leftovers failed", error);
    }
  });
  return { status: "deleted", name };
}
