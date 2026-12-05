// What the link picker offers (0.8.1 spec §4.2.2): the fixtures that have a planogram, named as /planograms names them
// (lowers and non-anchor run racks left out), each with its Quick Adjust: the open draft, else the published one.

import "server-only";

import { loadLayout } from "@/lib/layout/load";
import { planogramList } from "@/lib/planograms/list";

import { adjustmentsOf, planogramIdsByFixture } from "./queries";
import type { LinkChoice } from "./types";

export async function linkChoices(storeId: string): Promise<LinkChoice[]> {
  const [layout, planogramOf] = await Promise.all([loadLayout(storeId), planogramIdsByFixture(storeId)]);
  const items = planogramList(layout, []).flatMap((g) => g.items).filter((i) => planogramOf.has(i.fixtureId));
  const adjustments = await adjustmentsOf(storeId, items.map((i) => planogramOf.get(i.fixtureId)!.id));
  return items.map((i) => {
    const p = planogramOf.get(i.fixtureId)!;
    return { planogramId: p.id, fixtureId: i.fixtureId, name: i.name, publishedVersion: p.publishedVersion, dueDate: p.dueDate, adjustmentId: adjustments.get(p.id) ?? null };
  });
}
