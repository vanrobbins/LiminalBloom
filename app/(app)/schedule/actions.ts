"use server";

// Schedule actions (0.8.2 spec §5.1, §8). Each holds schedule.edit from the session, then calls the package, whose own
// first line is `canEdit` (read from the database again in the same request). The store and the person come from the
// session, never the request; ids in the input (people, tasks, days) are checked by the package against the store.

import { requireSwitchForAction, type Member } from "@/lib/current-member";
import { scheduleDeps } from "@/lib/schedule/deps";
import { scheduleSaveLimited } from "@/lib/schedule/limits";
import {
  createDay as createDayIn, deleteDay as deleteDayIn, saveCategories as saveCategoriesIn, saveDay as saveDayIn,
  type CategoriesResult, type CreateResult, type DeleteResult, type SaveResult,
} from "@liminal-bloom/scheduler/server";

const depsFor = (member: Member) => scheduleDeps(member.activeStoreId, { id: member.user.id, name: member.user.name || member.user.email });

export async function saveDay(input: unknown): Promise<SaveResult> {
  const check = await requireSwitchForAction("schedule.edit");
  if (check.status === "forbidden") return { ok: false, reason: "forbidden" };
  if (await scheduleSaveLimited(check.member.user.id)) return { ok: false, reason: "limited" };
  return saveDayIn(depsFor(check.member), input);
}

export async function createDay(input: unknown): Promise<CreateResult> {
  const check = await requireSwitchForAction("schedule.edit");
  if (check.status === "forbidden") return { ok: false, reason: "forbidden" };
  return createDayIn(depsFor(check.member), input);
}

export async function deleteDay(input: unknown): Promise<DeleteResult> {
  const check = await requireSwitchForAction("schedule.edit");
  if (check.status === "forbidden") return { ok: false, reason: "forbidden" };
  return deleteDayIn(depsFor(check.member), input);
}

export async function saveCategories(input: unknown): Promise<CategoriesResult> {
  const check = await requireSwitchForAction("schedule.edit");
  if (check.status === "forbidden") return { ok: false, reason: "forbidden" };
  return saveCategoriesIn(depsFor(check.member), input);
}
