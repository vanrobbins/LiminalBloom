// Where a send may go (0.7.4 spec §4.2, §6, §7): the target must belong to the guard's company, and a regional
// manager's target is a store in their region or their region (read from role_assignments here, never from input).
// Returns the name copied onto the record and the SQL that lists the target's stores.

import "server-only";

import { and, eq, sql, type SQL } from "drizzle-orm";

import { db } from "@/db";
import { organization } from "@/db/auth-schema";
import { regions, roleAssignments, storeProfiles, volumeGroups } from "@/db/schema";
import { groupIdOf, groupStores, type StoreGroup } from "@/lib/companies/groups-sql";

import type { SendTarget } from "./send-input";

export const sendRegionOnlyText = "You can only send stock to a store in your region, or to your region.";
export const sendNoRegionText = "You have no region to send stock to.";

/** What the actor's `company.stock` allows (the switch itself is checked by the action's guard). */
export type SendActor = { userId: string; name: string; companyId: string; scope: "all" | "region" };

/** The actor for a person's `company.stock`: null without the switch, "region" for a regional manager. */
export function sendActorFor(user: { id: string; name: string }, company: { id: string; role: string; switches: readonly string[] }): SendActor | null {
  if (!company.switches.includes("company.stock")) return null;
  return { userId: user.id, name: user.name, companyId: company.id, scope: company.role === "regional_manager" ? "region" : "all" };
}

export type ResolvedTarget = { kind: SendTarget["kind"]; id: string | null; name: string; stores: SQL };
export type TargetProblem = { status: "invalid-target" } | { status: "refused"; message: string };

const climateName = (c: string) => c.charAt(0).toUpperCase() + c.slice(1);

/** The target with its copied name and store list, or why not. Reads only inside the company. */
export async function resolveTarget(catalogId: string, actor: SendActor, target: SendTarget): Promise<ResolvedTarget | TargetProblem> {
  let mine: string | null = null;
  if (actor.scope === "region") {
    const [row] = await db
      .select({ regionId: roleAssignments.regionId })
      .from(roleAssignments)
      .where(and(eq(roleAssignments.companyId, actor.companyId), eq(roleAssignments.userId, actor.userId), eq(roleAssignments.role, "regional_manager")));
    if (!row?.regionId) return { status: "refused", message: sendNoRegionText };
    mine = row.regionId;
    if (target.kind !== "store" && !(target.kind === "region" && target.regionId === mine)) return { status: "refused", message: sendRegionOnlyText };
  }
  switch (target.kind) {
    case "store": {
      const [store] = await db
        .select({ name: organization.name, regionId: storeProfiles.regionId })
        .from(storeProfiles)
        .innerJoin(organization, eq(organization.id, storeProfiles.storeId))
        .where(and(eq(storeProfiles.storeId, target.storeId), eq(storeProfiles.companyId, actor.companyId)));
      if (!store) return { status: "invalid-target" };
      if (mine && store.regionId !== mine) return { status: "refused", message: sendRegionOnlyText };
      const stores = sql`select sc.store_id from store_catalogs sc where sc.catalog_id = ${catalogId}::uuid and sc.store_id = ${target.storeId}`;
      return { kind: "store", id: target.storeId, name: store.name, stores };
    }
    case "region": {
      const [region] = await db.select({ name: regions.name }).from(regions).where(and(eq(regions.id, target.regionId), eq(regions.companyId, actor.companyId)));
      return region ? { kind: "region", id: target.regionId, name: region.name, stores: groupStores(catalogId, target as StoreGroup) } : { status: "invalid-target" };
    }
    case "volume": {
      const [group] = await db.select({ name: volumeGroups.name }).from(volumeGroups).where(and(eq(volumeGroups.id, target.volumeGroupId), eq(volumeGroups.companyId, actor.companyId)));
      return group ? { kind: "volume", id: target.volumeGroupId, name: group.name, stores: groupStores(catalogId, target as StoreGroup) } : { status: "invalid-target" };
    }
    case "climate":
      return { kind: "climate", id: groupIdOf(target), name: climateName(target.climate), stores: groupStores(catalogId, target) };
    case "all":
      return { kind: "all", id: null, name: "All stores", stores: groupStores(catalogId, target) };
  }
}
