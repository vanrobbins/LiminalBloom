// The group an assignment is for (0.7.3 spec §3, §4.2): "All stores" or a region. A regional manager is given their own
// region only: it is preselected and there is no "All stores". The server refuses anything else.

"use client";

import { useId } from "react";

import { FIELD_CLASSES } from "@/components/ui/password-field";

export type AssignRegion = { id: string; name: string };
export type GroupChoice = { kind: "all" } | { kind: "region"; regionId: string };

/** What the person may assign to: every region and "All stores", or their own region alone. */
export type AssignOptions = { canAssignAll: boolean; regions: AssignRegion[] };

const ALL = "all";

export const choiceOf = (value: string): GroupChoice => (value === ALL ? { kind: "all" } : { kind: "region", regionId: value });
export const firstChoice = (options: AssignOptions): string => (options.canAssignAll ? ALL : (options.regions[0]?.id ?? ""));
export const groupLabel = (value: string, options: AssignOptions): string => (value === ALL ? "All stores" : (options.regions.find((r) => r.id === value)?.name ?? "that region"));

export function GroupSelect({ value, options, onChange }: { value: string; options: AssignOptions; onChange: (value: string) => void }) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm text-ink">
        Assign to
      </label>
      <select id={id} value={value} onChange={(event) => onChange(event.target.value)} className={FIELD_CLASSES}>
        {options.canAssignAll ? <option value={ALL}>All stores</option> : null}
        {options.regions.map((region) => (
          <option key={region.id} value={region.id}>
            {region.name}
          </option>
        ))}
      </select>
    </div>
  );
}
