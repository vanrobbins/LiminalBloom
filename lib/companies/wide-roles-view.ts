// What /company/roles and /company's Roles section read (spec 0.7.1d, 5.1): the company-wide roles in ladder order,
// the company's stores (their names, for the review's line), and the latest wide_role_* events. Runs as the table
// owner with the company id from the person's own access.

import "server-only";

import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";

import { db } from "@/db";
import { organization } from "@/db/auth-schema";
import { companyEvents, companyWideRoles, storeProfiles } from "@/db/schema";
import { companyRole } from "@/lib/access/company-roles";
import { cleanSwitches } from "@/lib/access/switches";
import type { RolesView } from "@/lib/access/roles-view";

import type { CompanyPerson } from "./guard";
import { companyEventText } from "./events-text";
import { WIDE_ROLE_EVENTS } from "./wide-roles-activity";
import { wideView } from "./wide-roles-rows";

const ACTIVITY_LIMIT = 20;

export async function companyRolesView({ company }: CompanyPerson): Promise<RolesView> {
  const canEdit = company.switches.includes("company.roles");
  const [defs, stores, events] = await Promise.all([
    db.select().from(companyWideRoles).where(eq(companyWideRoles.companyId, company.id)).orderBy(asc(companyWideRoles.rank)),
    db.select({ name: organization.name }).from(storeProfiles).innerJoin(organization, eq(organization.id, storeProfiles.storeId)).where(eq(storeProfiles.companyId, company.id)).orderBy(asc(organization.name)),
    db
      .select()
      .from(companyEvents)
      .where(and(eq(companyEvents.companyId, company.id), inArray(companyEvents.event, [...WIDE_ROLE_EVENTS])))
      .orderBy(desc(companyEvents.createdAt))
      .limit(ACTIVITY_LIMIT),
  ]);
  const roles = defs.map((d) => ({ id: d.id, name: d.name, rank: d.rank, version: d.version, switches: [...cleanSwitches(d.switches)], requiresTwoFactor: d.requiresTwoFactor }));
  return {
    ...wideView(roles, canEdit, canEdit ? companyRole(company.role).storeSwitches : [], stores.map((s) => s.name)),
    viewerIsCompany: true,
    storeKind: "company",
    activity: events.map((e) => ({ id: e.id, text: companyEventText({ event: e.event, actorName: e.actorName, detail: e.detail }), at: e.createdAt.toISOString() })),
  };
}

/** "3 company-wide roles · used in 6 stores": the whole company's counts, whatever region the viewer has. */
export async function wideRolesSummary(companyId: string): Promise<{ roles: number; stores: number }> {
  const { rows } = await db.execute<{ roles: number; stores: number }>(
    sql`select (select count(*)::int from company_wide_roles where company_id = ${companyId}) as roles, (select count(*)::int from store_profiles where company_id = ${companyId}) as stores`,
  );
  return { roles: Number(rows[0]?.roles ?? 0), stores: Number(rows[0]?.stores ?? 0) };
}
