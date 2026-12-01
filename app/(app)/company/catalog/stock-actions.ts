"use server";

// /company/catalog's stock (0.7.4 spec §4.2, §5.4, §6): sending stock and reading it hold `company.stock`. The company, the
// catalog and a regional manager's region come from the guard and the database, never the request; the target and numbers
// are parsed and checked in lib/stock/send.ts.

import { z } from "zod";

import { requireCompanyForAction } from "@/lib/companies/guard";
import { catalogIdForCompany } from "@/lib/db/with-catalog";
import { productInCatalog, productStockByStore, sentHistory, type ProductStock, type SentRow } from "@/lib/stock/company-reads";
import { sendStock, type SendOutcome } from "@/lib/stock/send";
import { previewSend, type SendPreview } from "@/lib/stock/send-preview";
import { sendActorFor } from "@/lib/stock/send-target";

export type SendReply = SendOutcome | { status: "forbidden" };
export type PreviewReply = SendPreview | { status: "forbidden" };
export type StockReadReply = { status: "ok"; stock: ProductStock; sent: SentRow[] } | { status: "forbidden" } | { status: "not-found" };

/** Sends stock of one product to the stores of a target that carry it. */
export async function sendStockAction(raw: unknown): Promise<SendReply> {
  const check = await requireCompanyForAction("company.stock");
  if (check.status === "forbidden") return { status: "forbidden" };
  const { person } = check;
  const actor = sendActorFor(person.user, person.company);
  if (!actor) return { status: "forbidden" };
  return sendStock(await catalogIdForCompany(person.company.id), actor, raw);
}

/** A product's stock in every store that carries it, and its sends (a regional manager: their region's). */
export async function productStockAction(productId: unknown): Promise<StockReadReply> {
  const check = await requireCompanyForAction("company.stock");
  if (check.status === "forbidden") return { status: "forbidden" };
  const { company } = check.person;
  const id = z.uuid().safeParse(productId);
  if (!id.success) return { status: "not-found" };
  const catalogId = await catalogIdForCompany(company.id);
  // A regional manager with no region reads nothing ("" matches none), never the company's.
  const regionId = company.role === "regional_manager" ? (company.regionId ?? "") : null;
  if (!(await productInCatalog(catalogId, id.data))) return { status: "not-found" };
  const [stock, sent] = await Promise.all([productStockByStore(catalogId, id.data, regionId), sentHistory(catalogId, id.data, regionId)]);
  return { status: "ok", stock, sent };
}

/** What a send to this target would reach for one product (carriers per volume group, the stores that don't carry it, the sizes). */
export async function sendPreviewAction(productId: unknown, target: unknown): Promise<PreviewReply> {
  const check = await requireCompanyForAction("company.stock");
  if (check.status === "forbidden") return { status: "forbidden" };
  const { person } = check;
  const actor = sendActorFor(person.user, person.company);
  if (!actor) return { status: "forbidden" };
  return previewSend(await catalogIdForCompany(person.company.id), actor, productId, target);
}
