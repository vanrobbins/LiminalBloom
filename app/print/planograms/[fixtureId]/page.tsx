// Print one planogram (0.7.6 spec §6.2): the published one with its Quick Adjust (default), ?version=K a past version,
// ?draft the draft for those who may draft or publish (everyone else gets the published one), ?key=0 without the key.

import { notFound, redirect } from "next/navigation";
import { z } from "zod";

import { PrintBar } from "@/components/planograms/printable/print-bar";
import { PrintFooter } from "@/components/planograms/printable/print-footer";
import { PrintablePlanogram } from "@/components/planograms/printable/printable-planogram";
import { can } from "@/lib/access/can";
import { requireMember } from "@/lib/current-member";
import { loadLayout } from "@/lib/layout/load";
import { planogramOwner } from "@/lib/planograms/faces";
import { loadPrintable } from "@/lib/planograms/print-load";
import { storeTimezone } from "@/lib/store-settings";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ fixtureId: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function PrintPlanogramPage({ params, searchParams }: Params) {
  const member = await requireMember();
  const { activeStoreId } = member;
  const { fixtureId } = await params;
  const query = await searchParams;
  if (!z.uuid().safeParse(fixtureId).success) notFound();

  const layout = await loadLayout(activeStoreId);
  const owner = planogramOwner(layout, fixtureId);
  if (!owner) notFound();
  if (owner.id !== fixtureId) {
    const rest = new URLSearchParams(Object.entries(query).flatMap(([k, v]) => (typeof v === "string" ? [[k, v]] : [])));
    redirect(`/print/planograms/${owner.id}${rest.size ? `?${rest}` : ""}`);
  }

  const versionNumber = z.coerce.number().int().min(1).safeParse(query.version);
  const sees = can(member, "planograms.draft") || can(member, "planograms.publish");
  const timeZone = await storeTimezone(activeStoreId);
  const storeName = member.stores.find((s) => s.id === activeStoreId)?.name ?? "Your store";
  const zoneName = layout.zones.find((z) => z.id === owner.zoneId)?.name ?? null;
  const printable = await loadPrintable({ storeId: activeStoreId, storeName, layout, zoneName, timeZone }, owner.id, { version: versionNumber.success ? versionNumber.data : undefined, draft: query.draft !== undefined }, sees);
  if (!printable) notFound();

  const keyOn = query.key !== "0";
  const kept = new URLSearchParams(Object.entries(query).flatMap(([k, v]) => (typeof v === "string" && k !== "key" ? [[k, v]] : [])));
  if (keyOn) kept.set("key", "0");
  const keyHref = `/print/planograms/${owner.id}${kept.size ? `?${kept}` : ""}`;

  return (
    <>
      <PrintBar backHref={`/planograms/${owner.id}`} backLabel={`Back to ${printable.scope.fixtureName}`} keyOn={keyOn} keyHref={keyHref} />
      <PrintablePlanogram {...printable} options={{ key: keyOn }} />
      <PrintFooter now={new Date().toISOString()} timeZone={timeZone} />
    </>
  );
}
