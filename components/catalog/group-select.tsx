// The group an assignment is for (0.7.3 spec §3, §4.2; 0.7.4 spec 4.4): "All stores", a region, a volume group or a
// climate that some store has. A regional manager is given their own region only: it is preselected and there is no
// "All stores". The server refuses anything else.

"use client";

import { useId } from "react";

import { FIELD_CLASSES } from "@/components/ui/password-field";
import { CLIMATE_LABEL, type ClimateWord } from "@/lib/companies/climate-words";

export type AssignRegion = { id: string; name: string };
export type GroupChoice = { kind: "all" } | { kind: "region"; regionId: string } | { kind: "volume"; volumeGroupId: string } | { kind: "climate"; climate: ClimateWord };

/** What the person may assign to: every region and "All stores", or their own region alone. Volume groups and climates (owner and Corporate Admin only) are optional. */
export type AssignOptions = { canAssignAll: boolean; regions: AssignRegion[]; volumes?: AssignRegion[]; climates?: ClimateWord[] };

const ALL = "all";
const VOLUME = "volume:";
const CLIMATE = "climate:";

export const choiceOf = (value: string): GroupChoice =>
  value === ALL
    ? { kind: "all" }
    : value.startsWith(VOLUME)
      ? { kind: "volume", volumeGroupId: value.slice(VOLUME.length) }
      : value.startsWith(CLIMATE)
        ? { kind: "climate", climate: value.slice(CLIMATE.length) as ClimateWord }
        : { kind: "region", regionId: value };
export const firstChoice = (options: AssignOptions): string => (options.canAssignAll ? ALL : (options.regions[0]?.id ?? ""));
export const groupLabel = (value: string, options: AssignOptions): string => {
  if (value === ALL) return "All stores";
  if (value.startsWith(VOLUME)) return options.volumes?.find((v) => `${VOLUME}${v.id}` === value)?.name ?? "that volume group";
  if (value.startsWith(CLIMATE)) return `${CLIMATE_LABEL[value.slice(CLIMATE.length) as ClimateWord] ?? "that"} stores`;
  return options.regions.find((r) => r.id === value)?.name ?? "that region";
};

export function GroupSelect({ value, options, onChange }: { value: string; options: AssignOptions; onChange: (value: string) => void }) {
  const id = useId();
  const volumes = options.volumes ?? [];
  const climates = options.climates ?? [];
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
        {volumes.map((group) => (
          <option key={group.id} value={`${VOLUME}${group.id}`}>
            {`Volume: ${group.name}`}
          </option>
        ))}
        {climates.map((climate) => (
          <option key={climate} value={`${CLIMATE}${climate}`}>
            {`Climate: ${CLIMATE_LABEL[climate]}`}
          </option>
        ))}
      </select>
    </div>
  );
}
