// What a send would reach, before it is sent (0.7.4 spec §4.2, §5.5): the target's stores by volume group, how many carry
// the product and the names of those that don't, plus the product's sizes (the dialog's grid). Read-only; the target is
// checked exactly as a send checks it (send-target.ts), so a regional manager previews their region only.

import "server-only";

import { and, asc, eq, sql } from "drizzle-orm";
import { z } from "zod";

import { db } from "@/db";
import { productSizes, products } from "@/db/schema";

import type { ReachGroup } from "./reach-text";
import { sendTarget } from "./send-input";
import { resolveTarget, type SendActor } from "./send-target";

export type SendPreview =
  | { status: "ok"; targetKind: string; targetName: string; sizes: { id: string; label: string }[]; groups: ReachGroup[] }
  | { status: "not-found" | "invalid-target" }
  | { status: "refused"; message: string };

/** Most skipped names listed per group; the count is always whole. */
const NAMES = 50;

export async function previewSend(catalogId: string, actor: SendActor, productId: unknown, rawTarget: unknown): Promise<SendPreview> {
  const id = z.uuid().safeParse(productId);
  const parsed = sendTarget.safeParse(rawTarget);
  if (!id.success) return { status: "not-found" };
  if (!parsed.success) return { status: "invalid-target" };
  const [product] = await db.select({ id: products.id }).from(products).where(and(eq(products.catalogId, catalogId), eq(products.id, id.data)));
  if (!product) return { status: "not-found" };
  const target = await resolveTarget(catalogId, actor, parsed.data);
  if ("status" in target) return target;
  const [sizes, rows] = await db.batch([
    db.select({ id: productSizes.id, label: productSizes.label }).from(productSizes).where(eq(productSizes.productId, id.data)).orderBy(asc(productSizes.position), asc(productSizes.label)),
    db.execute(sql`
      select coalesce(prof.volume_group_id::text, 'none') as key, coalesce(vg.name, 'No volume group') as name,
        count(*) filter (where sp.store_id is not null)::int as carry,
        coalesce((array_agg(o.name order by o.name) filter (where sp.store_id is null))[1:${NAMES}], '{}') as skipped_names,
        (count(*) filter (where sp.store_id is null))::int as skipped
      from (${target.stores}) t
      join store_profiles prof on prof.store_id = t.store_id
      join organization o on o.id = t.store_id
      left join volume_groups vg on vg.id = prof.volume_group_id
      left join store_products sp on sp.store_id = t.store_id and sp.catalog_id = ${catalogId}::uuid and sp.product_id = ${id.data}::uuid
      group by 1, 2
      order by (min(prof.volume_group_id::text) is null), 2`),
  ]);
  const groups = (rows.rows as { key: string; name: string; carry: number; skipped_names: string[]; skipped: number }[]).map(
    (r): ReachGroup => ({ key: r.key, name: r.name, carry: r.carry, skippedNames: r.skipped_names, skipped: r.skipped }),
  );
  return { status: "ok", targetKind: target.kind, targetName: target.name, sizes, groups };
}
