// Where stock goes (0.7.4 spec §5.5): one store, All stores, a region, a volume group or a climate that some store has.
// A regional manager is given their own stores and region only; the server refuses anything else.

"use client";

import { useId } from "react";

import { FIELD_CLASSES } from "@/components/ui/password-field";
import { CLIMATE_LABEL, type ClimateWord } from "@/lib/companies/climate-words";
import type { SendTarget } from "@/lib/stock/send-input";

type Named = { id: string; name: string };

/** What the person may send to: `canSendAll` for the owner and Corporate Admins (who also get volume groups and climates). */
export type SendOptions = { canSendAll: boolean; stores: Named[]; regions: Named[]; volumes: Named[]; climates: ClimateWord[] };

export function targetOf(value: string): SendTarget {
  if (value === "all") return { kind: "all" };
  const at = value.indexOf(":");
  const id = value.slice(at + 1);
  const kind = value.slice(0, at);
  if (kind === "store") return { kind: "store", storeId: id };
  if (kind === "volume") return { kind: "volume", volumeGroupId: id };
  if (kind === "climate") return { kind: "climate", climate: id as ClimateWord };
  return { kind: "region", regionId: id };
}

export const firstTarget = (o: SendOptions): string => (o.canSendAll ? "all" : o.stores[0] ? `store:${o.stores[0].id}` : o.regions[0] ? `region:${o.regions[0].id}` : "");

function Group({ label, children }: { label: string; children: React.ReactNode[] }) {
  return children.length > 0 ? <optgroup label={label}>{children}</optgroup> : null;
}

export function SendTargetSelect({ value, options, onChange }: { value: string; options: SendOptions; onChange: (value: string) => void }) {
  const id = useId();
  const opt = (prefix: string, key: string, name: string) => (
    <option key={key} value={`${prefix}:${key}`}>
      {name}
    </option>
  );
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm text-ink">
        Send to
      </label>
      <select id={id} value={value} onChange={(event) => onChange(event.target.value)} className={FIELD_CLASSES}>
        {options.canSendAll ? <option value="all">All stores</option> : null}
        <Group label="Regions">{options.regions.map((r) => opt("region", r.id, r.name))}</Group>
        <Group label="Volume groups">{options.volumes.map((v) => opt("volume", v.id, v.name))}</Group>
        <Group label="Climates">{options.climates.map((c) => opt("climate", c, CLIMATE_LABEL[c]))}</Group>
        <Group label="Stores">{options.stores.map((s) => opt("store", s.id, s.name))}</Group>
      </select>
    </div>
  );
}
