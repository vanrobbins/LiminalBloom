// Quick Adjust commands for the palette, split from commands.ts to keep it short.

import { Zap } from "lucide-react";

import { can, type Holder } from "@/lib/access/can";

import type { PaletteIndex, PaletteItem, PaletteProducts } from "./types";

/**
 * Quick Adjust <fixture> and Adjust <product> (0.7.0.9, DECISIONS 11-17 Q7; this extends spec §3.3 on purpose). They
 * come from what the palette has loaded, so they are a separate list the groups add only while something is typed. A
 * planogram needs a published version to have an adjust page; a product needs the server to have named its fixture,
 * which it does only for planograms.draft. The ids start "action:adjust:" so Recent never keeps them.
 */
export function adjustCommands(
  holder: Holder,
  index: PaletteIndex | null,
  products: PaletteProducts | null,
): PaletteItem[] {
  if (!can(holder, "planograms.draft")) return [];
  const command = (
    id: string,
    label: string,
    keywords: string,
    href: string,
  ): PaletteItem => ({
    kind: "action",
    id: `action:adjust:${id}`,
    label,
    keywords,
    icon: Zap,
    target: { href },
  });
  return [
    ...(index?.planograms ?? [])
      .filter((p) => p.published)
      .map((p) =>
        command(
          `planogram:${p.fixtureId}`,
          `Quick Adjust ${p.name}`,
          `${p.typeHint ?? ""} ${p.zoneName} sold out`,
          `/planograms/${p.fixtureId}/adjust`,
        ),
      ),
    ...(products?.products ?? []).flatMap((p) =>
      p.adjustFixtureId
        ? [
            command(
              `product:${p.id}`,
              `Adjust ${p.name}`,
              `${p.styleNumber ?? p.name} quick`,
              `/planograms/${p.adjustFixtureId}/adjust?product=${p.id}`,
            ),
          ]
        : [],
    ),
  ];
}
