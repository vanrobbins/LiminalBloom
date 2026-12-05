"use client";

// Floor / VM (0.8.3 spec §4.5): which Hub top this visit shows. The shown value comes from the server; a choice only
// navigates to `?view=`, nothing is stored, so the next visit is back to the time rule.

import { SegmentedControl } from "@liminal-bloom/ui/segmented-control";
import { useRouter } from "next/navigation";

import { InfoPopover } from "@/components/ui/info-popover";
import type { HubView } from "@/lib/my-day/view";

const OPTIONS = [
  { value: "floor", label: "Floor" },
  { value: "vm", label: "VM" },
] as const;

export function FloorVmToggle({ view }: { view: HubView }) {
  const router = useRouter();
  return (
    <div className="mb-4 flex items-center gap-1">
      <SegmentedControl label="Hub view" options={OPTIONS} value={view} onChange={(v) => (v === view ? undefined : router.push(`/home?view=${v}`))} />
      <InfoPopover term="floorVm" />
    </div>
  );
}
