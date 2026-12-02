// Print a zone (0.7.6 spec §6.3): every planogram in it that is published, in the order /planograms lists them, each
// starting a page (published + Quick Adjust only), with the ones not published named first. At most 20 print.

import { notFound } from "next/navigation";
import { z } from "zod";

import { PrintBar } from "@/components/planograms/printable/print-bar";
import { PrintFooter } from "@/components/planograms/printable/print-footer";
import { ZonePrint } from "@/components/planograms/printable/zone-print";
import { requireMember } from "@/lib/current-member";
import { loadLayout } from "@/lib/layout/load";
import { planogramList } from "@/lib/planograms/list";
import { ZONE_PRINT_CAP } from "@/lib/planograms/print";
import { loadPrintable } from "@/lib/planograms/print-load";
import { planogramSummaries } from "@/lib/planograms/queries";
import { storeTimezone } from "@/lib/store-settings";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ zoneId: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function PrintZonePage({ params, searchParams }: Params) {
  const member = await requireMember();
  const { activeStoreId } = member;
  const { zoneId } = await params;
  const query = await searchParams;
  if (!z.uuid().safeParse(zoneId).success) notFound();

  const layout = await loadLayout(activeStoreId);
  const zone = layout.zones.find((x) => x.id === zoneId);
  if (!zone) notFound();

  const [summaries, timeZone] = await Promise.all([planogramSummaries(activeStoreId, false), storeTimezone(activeStoreId)]);
  const items = planogramList(layout, summaries).find((g) => g.zoneId === zoneId)?.items ?? [];
  const published = items.filter((i) => i.publishedVersion !== null);
  const storeName = member.stores.find((s) => s.id === activeStoreId)?.name ?? "Your store";
  const where = { storeId: activeStoreId, storeName, layout, zoneName: zone.name, timeZone };
  const shown = await Promise.all(published.slice(0, ZONE_PRINT_CAP).map((i) => loadPrintable(where, i.fixtureId, {}, false)));

  const keyOn = query.key !== "0";
  const keyHref = `/print/zones/${zoneId}${keyOn ? "?key=0" : ""}`;
  const planograms = shown.flatMap((p) => (p ? [{ ...p, options: { key: keyOn } }] : []));

  return (
    <>
      <PrintBar backHref="/planograms" backLabel="Back to Planograms" keyOn={keyOn} keyHref={keyHref} />
      <ZonePrint zoneName={zone.name} planograms={planograms} total={published.length > ZONE_PRINT_CAP ? published.length : planograms.length} unpublished={items.filter((i) => i.publishedVersion === null).map((i) => i.name)} />
      <PrintFooter now={new Date().toISOString()} timeZone={timeZone} />
    </>
  );
}
