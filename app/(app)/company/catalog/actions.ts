"use server";

// /company/catalog's assignments (0.7.3 spec §4.2). Assigning needs `company.assign`, and a regional manager's group is their own region only (lib/catalog/assign.ts checks it
// against role_assignments). The catalog comes from the company guard; input is parsed here.

import { z } from "zod";

import { ASSIGN_MAX, assignActorFor, assignProduct, unassignProduct, type AssignGroup, type AssignOutcome, type UnassignOutcome } from "@/lib/catalog/assign";
import { searchCatalogIds } from "@/lib/catalog/queries";
import { requireCompanyForAction } from "@/lib/companies/guard";
import { catalogIdForCompany } from "@/lib/db/with-catalog";
import { searchInput } from "@/lib/products/schemas";
import { styleProductIds } from "@/lib/products/styles-read";

const group = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("all") }),
  z.object({ kind: z.literal("region"), regionId: z.uuid() }),
  z.object({ kind: z.literal("volume"), volumeGroupId: z.uuid() }),
  z.object({ kind: z.literal("climate"), climate: z.enum(["hot", "cold", "temperate"]) }),
]);
const uuid = z.uuid();

export type AssignReply = AssignOutcome | { status: "forbidden" } | { status: "not-found" };
export type UnassignReply = UnassignOutcome | { status: "forbidden" } | { status: "not-found" };

/** Assigns the chosen products (one, from the sheet) to the group. */
export async function assignProductsAction(productIds: unknown, rawGroup: unknown): Promise<AssignReply> {
  const check = await requireCompanyForAction("company.assign");
  if (check.status === "forbidden") return { status: "forbidden" };
  const { person } = check;
  const actor = assignActorFor(person.user.id, person.company);
  if (!actor) return { status: "forbidden" };
  const catalogId = await catalogIdForCompany(person.company.id);
  const ids = z.array(uuid).safeParse(productIds);
  const chosen = group.safeParse(rawGroup);
  if (!ids.success || !chosen.success) return { status: "not-found" };
  return assignProduct(catalogId, actor, ids.data, chosen.data as AssignGroup);
}

/** Assigns every colorway of a style to the group: one assignment per colorway, the same fan-out as one product. */
export async function assignStyleAction(styleId: unknown, rawGroup: unknown): Promise<AssignReply> {
  const check = await requireCompanyForAction("company.assign");
  if (check.status === "forbidden") return { status: "forbidden" };
  const { person } = check;
  const actor = assignActorFor(person.user.id, person.company);
  if (!actor) return { status: "forbidden" };
  const catalogId = await catalogIdForCompany(person.company.id);
  const chosen = group.safeParse(rawGroup);
  if (!uuid.safeParse(styleId).success || !chosen.success) return { status: "not-found" };
  const ids = await styleProductIds(catalogId, styleId as string);
  if (ids.length === 0) return { status: "not-found" };
  return assignProduct(catalogId, actor, ids, chosen.data as AssignGroup);
}

/**
 * Assigns every product the filter matches ("Assign all shown"): the ids are read here from the filter, never sent, so
 * the list can't be longer than the person's screen said. Past the cap nothing is assigned and the reply says so.
 */
export async function assignFilteredAction(rawInput: unknown, rawGroup: unknown): Promise<AssignReply> {
  const check = await requireCompanyForAction("company.assign");
  if (check.status === "forbidden") return { status: "forbidden" };
  const { person } = check;
  const actor = assignActorFor(person.user.id, person.company);
  if (!actor) return { status: "forbidden" };
  const catalogId = await catalogIdForCompany(person.company.id);
  const input = searchInput.safeParse(rawInput);
  const chosen = group.safeParse(rawGroup);
  if (!input.success || !chosen.success) return { status: "not-found" };
  // One past the cap, so "too many" is told from "exactly the cap".
  const ids = await searchCatalogIds(catalogId, input.data, ASSIGN_MAX + 1);
  return assignProduct(catalogId, actor, ids, chosen.data as AssignGroup);
}

export async function unassignProductAction(productId: unknown, rawGroup: unknown): Promise<UnassignReply> {
  const check = await requireCompanyForAction("company.assign");
  if (check.status === "forbidden") return { status: "forbidden" };
  const { person } = check;
  const actor = assignActorFor(person.user.id, person.company);
  if (!actor) return { status: "forbidden" };
  const catalogId = await catalogIdForCompany(person.company.id);
  const chosen = group.safeParse(rawGroup);
  if (!uuid.safeParse(productId).success || !chosen.success) return { status: "not-found" };
  return unassignProduct(catalogId, actor, productId as string, chosen.data as AssignGroup);
}
