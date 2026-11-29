"use server";

// Company-wide role writes (spec 0.7.1d, 4 and 5.1). Each action starts with the company.roles guard, which re-reads
// the person from the session and the database on every call: the company id, the user and the company role handed
// to the writes in lib/companies/wide-roles-*.ts are the person's own, never the browser's, and the writes refuse again
// themselves. Ladder places arrive as ids (`builtin:<key>` or a definition id) and are parsed here. A write that
// went through refreshes this screen, /company's Roles section and every store's editor, which shows the copies.

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { SWITCHES } from "@/lib/access/switches";
import { requireCompanyForAction, type CompanyPerson } from "@/lib/companies/guard";
import { addWideRole, type AddWideRoleOutcome } from "@/lib/companies/wide-roles-add";
import { deleteWideRole, readWideDeleteCounts, type DeleteWideOutcome, type WideDeleteCounts } from "@/lib/companies/wide-roles-delete";
import { renameWideRole, setWideTwoFactor, type RenameWideOutcome, type TwoFactorWideOutcome } from "@/lib/companies/wide-roles-edit";
import { moveWideRole, type MoveWideOutcome } from "@/lib/companies/wide-roles-move";
import { saveWideSwitches, type SaveWideOutcome } from "@/lib/companies/wide-roles-permissions";
import { parseRefId } from "@/lib/companies/wide-roles-rows";
import type { WideRoleActor } from "@/lib/companies/wide-roles-sql";

const id = z.string().min(1).max(200);
const version = z.number().int().min(1).max(2_000_000_000);
const switches = z.array(z.enum(SWITCHES)).max(50);

const INVALID = { status: "invalid" } as const;
const FORBIDDEN = { status: "forbidden" } as const;
const WRITTEN = new Set(["added", "renamed", "set", "saved", "moved", "deleted"]);

/** The person's company and the actor the writes take, from a guard that passed. */
function holder({ user, company }: CompanyPerson): { companyId: string; actor: WideRoleActor } {
  return { companyId: company.id, actor: { userId: user.id, name: user.name, role: company.role } };
}

function written<T extends { status: string }>(outcome: T): T {
  if (WRITTEN.has(outcome.status)) for (const path of ["/company/roles", "/company", "/store/roles"]) revalidatePath(path);
  return outcome;
}

export async function addWideRoleAction(name: unknown, belowId: unknown, chosen: unknown): Promise<AddWideRoleOutcome | typeof FORBIDDEN | typeof INVALID> {
  const check = await requireCompanyForAction("company.roles");
  if (check.status === "forbidden") return FORBIDDEN;
  const who = holder(check.person);
  const parsed = z.tuple([z.string().max(500), id, switches]).safeParse([name, belowId, chosen]);
  const below = parsed.success ? parseRefId(parsed.data[1]) : null;
  if (!parsed.success || !below) return INVALID;
  return written(await addWideRole(who.companyId, who.actor, { name: parsed.data[0], below, switches: parsed.data[2] }));
}

export async function renameWideRoleAction(roleId: unknown, expectedVersion: unknown, name: unknown): Promise<RenameWideOutcome | typeof FORBIDDEN | typeof INVALID> {
  const check = await requireCompanyForAction("company.roles");
  if (check.status === "forbidden") return FORBIDDEN;
  const who = holder(check.person);
  const parsed = z.tuple([id, version, z.string().max(500)]).safeParse([roleId, expectedVersion, name]);
  if (!parsed.success) return INVALID;
  return written(await renameWideRole(who.companyId, who.actor, ...parsed.data));
}

export async function setWideTwoFactorAction(roleId: unknown, expectedVersion: unknown, on: unknown): Promise<TwoFactorWideOutcome | typeof FORBIDDEN | typeof INVALID> {
  const check = await requireCompanyForAction("company.roles");
  if (check.status === "forbidden") return FORBIDDEN;
  const who = holder(check.person);
  const parsed = z.tuple([id, version, z.boolean()]).safeParse([roleId, expectedVersion, on]);
  if (!parsed.success) return INVALID;
  return written(await setWideTwoFactor(who.companyId, who.actor, ...parsed.data));
}

export async function saveWideSwitchesAction(edits: unknown): Promise<SaveWideOutcome | typeof FORBIDDEN | typeof INVALID> {
  const check = await requireCompanyForAction("company.roles");
  if (check.status === "forbidden") return FORBIDDEN;
  const who = holder(check.person);
  const parsed = z.array(z.object({ roleId: id, version, switches })).min(1).max(100).safeParse(edits);
  if (!parsed.success) return INVALID;
  return written(await saveWideSwitches(who.companyId, who.actor, parsed.data));
}

export async function moveWideRoleAction(roleId: unknown, direction: unknown, neighbourId: unknown): Promise<MoveWideOutcome | typeof FORBIDDEN | typeof INVALID> {
  const check = await requireCompanyForAction("company.roles");
  if (check.status === "forbidden") return FORBIDDEN;
  const who = holder(check.person);
  const parsed = z.tuple([id, z.enum(["up", "down"]), id]).safeParse([roleId, direction, neighbourId]);
  const neighbour = parsed.success ? parseRefId(parsed.data[2]) : null;
  if (!parsed.success || !neighbour) return INVALID;
  return written(await moveWideRole(who.companyId, who.actor, parsed.data[0], parsed.data[1], neighbour));
}

/** Who holds each copy, read when the delete dialog opens. */
export async function wideDeleteCountsAction(roleId: unknown): Promise<WideDeleteCounts | typeof FORBIDDEN | typeof INVALID> {
  const check = await requireCompanyForAction("company.roles");
  if (check.status === "forbidden") return FORBIDDEN;
  const who = holder(check.person);
  const parsed = id.safeParse(roleId);
  return parsed.success ? readWideDeleteCounts(who.companyId, parsed.data) : INVALID;
}

/** `moveToId` is a ladder id, or null when nobody holds the role; `seenCount` is the dialog's `total`. */
export async function deleteWideRoleAction(roleId: unknown, moveToId: unknown, seenCount: unknown): Promise<DeleteWideOutcome | typeof FORBIDDEN | typeof INVALID> {
  const check = await requireCompanyForAction("company.roles");
  if (check.status === "forbidden") return FORBIDDEN;
  const who = holder(check.person);
  const parsed = z.tuple([id, id.nullable(), z.number().int().min(0).max(100_000)]).safeParse([roleId, moveToId, seenCount]);
  const moveTo = parsed.success && parsed.data[1] !== null ? parseRefId(parsed.data[1]) : null;
  if (!parsed.success || (parsed.data[1] !== null && !moveTo)) return INVALID;
  return written(await deleteWideRole(who.companyId, who.actor, parsed.data[0], moveTo, parsed.data[2]));
}
