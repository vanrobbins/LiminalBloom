// Helpers for tasks.spec.ts (0.8.1): a store of its own with a VM Manager (the sign-up's own account, moved to that role),
// a VM Worker joined behind the scenes, and Table 1 published as Version 1 (rows written straight to the development
// database as the owner, as quick-adjust-store.ts does). account-store.ts's clearAccounts removes the people and the
// store, and the store's tasks go with it (cascade).

import { randomUUID } from "node:crypto";

import { addProduct, catalogOf, sql } from "./map-store";
import { seedLiveStore } from "./live-planogram-store";

export type TasksSeed = { store: string; fixtureId: string; planId: string };

/** Table 1 with the pant, published as Version 1, and an in-stock Slim Pant (not placed). */
export async function seedTasksStore(store: string): Promise<TasksSeed> {
  await seedLiveStore(store);
  const db = sql();
  const [pant] = await db`select id, category_id from products where catalog_id = ${await catalogOf(store)} and style_number = 'E2E-HRP-01'`;
  await addProduct(store, { name: "E2E Slim Pant", styleNumber: "E2E-SP-01", categoryId: String(pant.category_id), color: "Black", sizeRange: "0–14" });
  const [fixture] = await db`select id from fixtures where store_id = ${store} and name = 'Table 1'`;
  const [face] = await db`select id from fixture_faces where store_id = ${store} and fixture_id = ${fixture.id}`;
  const planId = randomUUID();
  await db`insert into planograms (id, store_id, fixture_id, has_draft, published_version) values (${planId}, ${store}, ${fixture.id}, false, 1)`;
  await publishVersion(store, planId, String(fixture.id), String(face.id), String(pant.id), 1);
  return { store, fixtureId: String(fixture.id), planId };
}

async function publishVersion(store: string, planId: string, fixtureId: string, faceId: string, productId: string, number: number) {
  const entry = {
    faceId, faceLabel: "Top", side: "top", fixtureId, fixtureName: "Table 1", productId, productName: "E2E High-Rise Pant",
    styleNumber: "E2E-HRP-01", presentation: "folded", col: 0, row: 0, colSpan: 4, rowSpan: 2, pieceCount: 1, depth: 0,
  };
  await sql()`insert into planogram_versions (store_id, planogram_id, number, published_by_name, placements) values (${store}, ${planId}, ${number}, 'Pat Publisher', ${JSON.stringify([entry])}::jsonb)`;
}

/** A newer version goes live (what a publish does to the row): the old floor mark no longer belongs to it. */
export async function publishNewVersion(seed: TasksSeed): Promise<void> {
  const db = sql();
  const [row] = await db`select published_version as n from planograms where id = ${seed.planId}`;
  const [any] = await db`select placements from planogram_versions where planogram_id = ${seed.planId} order by number desc limit 1`;
  const next = Number(row.n) + 1;
  const [entry] = any.placements as { faceId: string; productId: string }[];
  await db`update planograms set published_version = ${next} where id = ${seed.planId}`;
  await publishVersion(seed.store, seed.planId, seed.fixtureId, entry.faceId, entry.productId, next);
}

/** A Quick Adjust on Table 1, as a draft: a task linked to it cannot be completed yet. */
export async function addDraftAdjustment(seed: TasksSeed): Promise<string> {
  const id = randomUUID();
  await sql()`insert into planogram_adjustments (id, store_id, planogram_id, based_on_version, state, created_by_name) values (${id}, ${seed.store}, ${seed.planId}, (select published_version from planograms where id = ${seed.planId}), 'draft', 'Pat Publisher')`;
  return id;
}

/** What publishing it does to the row, without its changes: the task can now be completed. */
export async function publishAdjustment(adjustmentId: string): Promise<void> {
  await sql()`update planogram_adjustments set state = 'published', published_at = now(), published_by_name = 'Pat Publisher' where id = ${adjustmentId}`;
}

/** The store's tasks as the database has them, oldest first: "Title:state". */
export async function taskStates(store: string): Promise<string[]> {
  const rows = await sql()`select title || ':' || state as s from tasks where store_id = ${store} order by created_at`;
  return rows.map((r) => String(r.s));
}

/** The planogram's version number, to show that completing a task does not move it. */
export async function planogramVersion(seed: TasksSeed): Promise<number> {
  const [row] = await sql()`select version as n from planograms where id = ${seed.planId}`;
  return Number(row.n);
}
