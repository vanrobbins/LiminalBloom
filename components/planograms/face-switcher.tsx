// Which face is shown (spec §5.2): enabled faces only; nothing for one face.
// The shown face is marked by a check and weight too, not colour alone.

"use client";

import { InfoPopover } from "@/components/ui/info-popover";
import { SegmentedControl } from "@/components/ui/segmented-control";
import type { PlanogramFace } from "@/lib/planograms/types";

type FaceSwitcherProps = { faces: readonly PlanogramFace[]; value: string; onChange: (faceId: string) => void; /** Auto-Build's proposal: how many new tiles each face has ("Front · 6 new"). */ news?: ReadonlyMap<string, number> };

export function FaceSwitcher({ faces, value, onChange, news }: FaceSwitcherProps) {
  if (faces.length <= 1) return null;
  return (
    <div className="flex max-w-full items-center gap-1">
      <SegmentedControl label="Side" options={faces.map((f) => ({ value: f.faceId, label: news?.get(f.faceId) ? `${f.label} · ${news.get(f.faceId)} new` : f.label }))} value={value} onChange={onChange} />
      <InfoPopover term="face" />
    </div>
  );
}
