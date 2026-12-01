// Set a region's climate, a store's climate and a store's volume group (0.7.4 spec 4.3). "None" clears a region's
// climate; "Same as region" clears a store's own. The server decides and refuses in words.

"use client";

import { useState } from "react";

import { setRegionClimateAction, setStoreClimateAction, setStoreVolumeGroupAction } from "@/app/(app)/company/actions";
import { FIELD_CLASSES } from "@/components/ui/password-field";
import { CLIMATE_CHOICES, CLIMATE_LABEL, type ClimateWord } from "@/lib/companies/climate-words";

import { ActionDialog } from "./action-dialog";

type Shared = { opener: HTMLElement | null; onClose: () => void };

const NONE = "";
const problem = (reply: { status: string; message: string }) => (reply.status === "saved" ? null : reply.message);

function Pick({ id, label, value, onChange, children }: { id: string; label: string; value: string; onChange: (value: string) => void; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm text-ink">
        {label}
      </label>
      <select id={id} value={value} onChange={(event) => onChange(event.target.value)} className={FIELD_CLASSES}>
        {children}
      </select>
    </div>
  );
}

const climateOptions = CLIMATE_CHOICES.map((c) => (
  <option key={c} value={c}>
    {CLIMATE_LABEL[c]}
  </option>
));

export function RegionClimateDialog({ region, climate, ...shared }: Shared & { region: { id: string; name: string }; climate: ClimateWord | null }) {
  const [value, setValue] = useState<string>(climate ?? NONE);
  return (
    <ActionDialog
      {...shared}
      title={`Set climate for ${region.name}`}
      description="Stores in this region take it unless a store sets its own."
      confirm="Save climate"
      loadingText="Saving…"
      ready={value !== (climate ?? NONE)}
      run={async () => problem(await setRegionClimateAction(region.id, value === NONE ? null : value))}
    >
      <Pick id="region-climate" label="Climate" value={value} onChange={setValue}>
        {climateOptions}
        <option value={NONE}>None</option>
      </Pick>
    </ActionDialog>
  );
}

/** `own` is the store's own climate (null = Same as region). */
export function StoreClimateDialog({ store, own, ...shared }: Shared & { store: { id: string; name: string }; own: ClimateWord | null }) {
  const [value, setValue] = useState<string>(own ?? NONE);
  return (
    <ActionDialog
      {...shared}
      title={`Set climate for ${store.name}`}
      confirm="Save climate"
      loadingText="Saving…"
      ready={value !== (own ?? NONE)}
      run={async () => problem(await setStoreClimateAction(store.id, value === NONE ? null : value))}
    >
      <Pick id="store-climate" label="Climate" value={value} onChange={setValue}>
        <option value={NONE}>Same as region</option>
        {climateOptions}
      </Pick>
    </ActionDialog>
  );
}

export function StoreVolumeDialog({ store, groupId, groups, ...shared }: Shared & { store: { id: string; name: string }; groupId: string | null; groups: { id: string; name: string }[] }) {
  const [value, setValue] = useState<string>(groupId ?? NONE);
  return (
    <ActionDialog
      {...shared}
      title={`Set volume for ${store.name}`}
      confirm="Save volume"
      loadingText="Saving…"
      ready={value !== (groupId ?? NONE)}
      run={async () => problem(await setStoreVolumeGroupAction(store.id, value === NONE ? null : value))}
    >
      <Pick id="store-volume" label="Volume" value={value} onChange={setValue}>
        <option value={NONE}>None</option>
        {groups.map((g) => (
          <option key={g.id} value={g.id}>
            {g.name}
          </option>
        ))}
      </Pick>
    </ActionDialog>
  );
}
