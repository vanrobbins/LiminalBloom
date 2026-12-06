// Deleting a store (0.8.10 spec §4.2). The database is right in ONE transaction: withdraw a pending upgrade request, then one
// statement that deletes the store row (every store table cascades; a company catalog is never touched) and, from that same delete,
// writes the store_deletions record and the company / platform event. A final statement fails when the store row is still there, so a
// delete that pinned the wrong company rolls the whole batch back and no audit row exists for a store that was not deleted.
// Blob images and realtime rooms are cleaned after commit (leftovers.ts). Runs as the table owner.

import "server-only";

import { sql } from "drizzle-orm";

import { db } from "@/db";
import { planogramRoom, storeRoom } from "@/lib/realtime/rooms";

type Row = Record<string, unknown>;

export type DeleteVia = "store" | "company" | "admin";
export type DeleteActor = { userId: string; name: string };
export type DeleteOutcome = { status: "deleted"; deletionId: string; name: string } | { status: "gone" | "changed" };

type Seen = { name: string; slug: string; companyId: string | null; catalogId: string | null; fixtureIds: string[]; counts: { products: number; planograms: number; fixtures: number; people: number } };

/** The store as it is now: names, its company, its own catalog and the counts the dialog and the record show. Null once gone. */
export async function readStoreToDelete(storeId: string): Promise<Seen | null> {
  const { rows } = await db.execute<Row>(sql`
    select o.name, o.slug, sp.company_id,
      (select c.id from catalogs c where c.store_id = o.id) as catalog_id,
      coalesce((select array_agg(f.id::text) from fixtures f where f.store_id = o.id), '{}') as fixture_ids,
      (select count(*) from store_products p where p.store_id = o.id)::int as products,
      (select count(*) from planograms g where g.store_id = o.id)::int as planograms,
      (select count(*) from fixtures f where f.store_id = o.id)::int as fixtures,
      (select count(*) from member m where m.organization_id = o.id)::int as people
    from organization o left join store_profiles sp on sp.store_id = o.id where o.id = ${storeId}`);
  const r = rows[0];
  if (!r) return null;
  return {
    name: String(r.name),
    slug: String(r.slug),
    companyId: r.company_id ? String(r.company_id) : null,
    catalogId: r.catalog_id ? String(r.catalog_id) : null,
    fixtureIds: (r.fixture_ids as string[]) ?? [],
    counts: { products: Number(r.products), planograms: Number(r.planograms), fixtures: Number(r.fixtures), people: Number(r.people) },
  };
}

const NOT_DELETED = "division by zero";

/**
 * `expect.companyId` is the company the caller saw the store in (null = standalone): a store that moved between standalone and a company
 * since reads `changed`. `reason` is the admin's, required for `via: "admin"`. `afterRead` is for tests (a store changing mid-delete).
 */
export async function deleteStore(storeId: string, actor: DeleteActor, via: DeleteVia, expect: { companyId: string | null }, reason?: string, afterRead?: () => Promise<void>): Promise<DeleteOutcome> {
  const seen = await readStoreToDelete(storeId);
  if (!seen) return { status: "gone" };
  if (seen.companyId !== expect.companyId) return { status: "changed" };
  if ((via === "admin") !== (typeof reason === "string" && reason !== "")) throw new Error("deleteStore: a reason goes with an admin delete and with nothing else");
  // Tests only: the moment between the read and the write, where the store can change under the caller.
  await afterRead?.();
  const rooms = [storeRoom(storeId), ...seen.fixtureIds.map((id) => planogramRoom(storeId, id))];
  // Liminal Bloom's own deletes show in a company as the company's help, never naming the admin (DECISIONS 11-11).
  const eventActor = via === "admin" ? { id: null, name: "Liminal Bloom" } : { id: actor.userId, name: actor.name };
  try {
    const [, done] = await db.batch([
      db.execute(sql`
        with w as (update company_requests set status = 'withdrawn', version = version + 1, updated_at = now() where store_id = ${storeId} and status = 'pending' returning id)
        update help_requests h set status = 'closed', closed_by = ${via === "store" ? "requester" : "admin"}::text, updated_at = now(), requester_seen_at = now(), version = h.version + 1
        where h.company_request_id in (select id from w) and h.status <> 'closed'`),
      db.execute(sql`
        with del as (
          delete from organization o where o.id = ${storeId} and (select sp.company_id from store_profiles sp where sp.store_id = o.id) is not distinct from ${expect.companyId}::text returning o.id),
        rec as (
          insert into store_deletions (store_id, store_name, store_slug, company_id, catalog_id, rooms, via, deleted_by, deleted_by_name, reason, counts)
          select ${storeId}, ${seen.name}, ${seen.slug}, ${seen.companyId}::text, ${seen.catalogId}::uuid, ${sql`ARRAY[${sql.join(rooms.map((r) => sql`${r}::text`), sql`, `)}]::text[]`}, ${via}, ${actor.userId}::text, ${actor.name}, ${reason ?? null}::text, ${JSON.stringify(seen.counts)}::jsonb
          from del returning id),
        cev as (
          insert into company_events (company_id, actor_id, actor_name, event, detail)
          select ${seen.companyId}::text, ${eventActor.id}::text, ${eventActor.name}::text, 'store_deleted', ${JSON.stringify({ store: seen.name })}::jsonb from del where ${seen.companyId}::text is not null returning id),
        pev as (
          insert into platform_events (actor_id, actor_name, action, target_kind, target_id, target_label, company_id, reason, detail)
          select ${actor.userId}::text, ${actor.name}::text, 'store_deleted', 'store', ${storeId}::text, ${seen.name}::text, ${seen.companyId}::text, ${reason ?? ""}::text, ${JSON.stringify(seen.counts)}::jsonb from del where ${via === "admin"} returning id)
        select (select id from rec) as id`),
      db.execute(sql`select 1 / (length(id) - length(id)) from organization where id = ${storeId}`),
    ]);
    const id = (done.rows[0] as Row | undefined)?.id;
    return id ? { status: "deleted", deletionId: String(id), name: seen.name } : { status: "changed" };
  } catch (error) {
    if (String(error).includes(NOT_DELETED) || String((error as { cause?: unknown }).cause).includes(NOT_DELETED)) return { status: "changed" };
    throw error;
  }
}
