// Helpers for print.spec.ts (0.7.6): the worker's own store with Table 1 published (quick-adjust-store.ts), a Rack 1
// with a front and a back, both in one zone, and the pieces a spec needs to count. Rows go straight to the development
// database as the owner, like map-store.ts.

import { randomUUID } from "node:crypto";

import { seedRack, sql } from "./map-store";
import { seedAdjustable, type AdjustSeed } from "./quick-adjust-store";

export type PrintSeed = AdjustSeed & { rackId: string; zoneId: string; rackFaces: string[] };

/** Table 1 published; Rack 1 not (yet). One zone covers the whole floor so both sit in it. */
export async function seedPrintable(): Promise<PrintSeed> {
  const seed = await seedAdjustable();
  const { rackId } = await seedRack("Rack 1");
  const db = sql();
  const everywhere = JSON.stringify([{ x: 0, y: 0 }, { x: 480, y: 0 }, { x: 480, y: 360 }, { x: 0, y: 360 }]);
  const [zone] = await db`update zones set points = ${everywhere}::jsonb where store_id = ${seed.store} returning id`;
  await db`update fixtures set zone_id = ${zone.id} where store_id = ${seed.store}`;
  const faces = await db`select id, side from fixture_faces where fixture_id = ${rackId} order by side`;
  return { ...seed, rackId, zoneId: String(zone.id), rackFaces: faces.map((f) => String(f.id)) };
}

/** Publishes Rack 1 as Version 1 with one product on each face (two placements). */
export async function publishRack(seed: PrintSeed): Promise<void> {
  const db = sql();
  const planId = randomUUID();
  await db`insert into planograms (id, store_id, fixture_id, has_draft, published_version) values (${planId}, ${seed.store}, ${seed.rackId}, false, 1)`;
  const entry = (faceId: string, label: string, side: string, col: number) => ({
    faceId, faceLabel: label, side, fixtureId: seed.rackId, fixtureName: "Rack 1", productId: seed.pantId, productName: "E2E High-Rise Pant",
    styleNumber: "E2E-HRP-01", presentation: "folded", col, row: 0, colSpan: 4, rowSpan: 1, pieceCount: 2, depth: 0,
  });
  const [back, front] = seed.rackFaces; // ordered by side: back, front
  await db`insert into planogram_versions (store_id, planogram_id, number, published_by_name, placements) values (${seed.store}, ${planId}, 1, 'Pat Publisher', ${JSON.stringify([entry(front, "Front", "front", 0), entry(back, "Back", "back", 2)])}::jsonb)`;
}
