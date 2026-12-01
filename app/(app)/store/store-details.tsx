// The Store panel's details card: the store's name and time zone (DECISIONS "Time", 10-12), which
// decides what "today" and overdue mean for everyone working there. With `store.settings` the two
// forms save as they change (R3, 0.7.0.5); everyone else reads them, with one line saying why not.

import Link from "next/link";

import { Card } from "@/components/ui/card";
import { InfoPopover } from "@/components/ui/info-popover";
import { climateLabel } from "@/lib/companies/climate-words";
import { zoneLabel } from "@/lib/time/zones";

import { StoreNameForm } from "./store-name-form";
import { TimezoneForm } from "./timezone-form";

/** Where a company store sits (spec 0.7.1 6.6). `href` is /company for a company person, else null (plain text). */
export type PartOf = { company: string; region: string | null; href: string | null };

/** A company store's volume group and climate (0.7.4 spec 5.2), read-only here; `climate` is as it resolves. */
export type StoreGroups = { volume: string | null; climate: string | null; climateOverridden: boolean; regionName: string | null };

type StoreDetailsProps = { name: string; zone: string; version: number; canManage: boolean; partOf?: PartOf | null; groups?: StoreGroups | null };

/** "Volume: High · Climate: Cold (from West)" or "Climate: Cold (set for this store)". */
export function groupsText({ volume, climate, climateOverridden, regionName }: StoreGroups): string {
  const where = climateOverridden ? " (set for this store)" : regionName ? ` (from ${regionName})` : "";
  return `Volume: ${volume ?? "None"} · Climate: ${climate === null ? "None" : `${climateLabel(climate)}${where}`}`;
}

export function StoreDetails({ name, zone, version, canManage, partOf = null, groups = null }: StoreDetailsProps) {
  return (
    <Card compact className="mb-6" role="region" aria-labelledby="store-details-heading">
      <h2 id="store-details-heading" className="mb-3 text-lg font-semibold text-ink">
        Store details
      </h2>
      {partOf ? (
        <p className="mb-3 text-sm text-ink-muted">
          Part of{" "}
          {partOf.href ? (
            <Link href={partOf.href} className="font-medium text-ink underline underline-offset-2">
              {partOf.company}
            </Link>
          ) : (
            <span className="font-medium text-ink">{partOf.company}</span>
          )}
          {partOf.region ? ` · ${partOf.region}` : null}
        </p>
      ) : null}
      {groups ? <p className="mb-3 text-sm text-ink-muted">{groupsText(groups)}</p> : null}
      {canManage ? (
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <StoreNameForm name={name} />
            <p className="text-sm text-ink-muted">Shown in the header and the store switcher, for everyone in the store.</p>
          </div>
          <div className="flex flex-col gap-1">
            {/* Version 0 = no settings row yet; saving makes it. */}
            <TimezoneForm zone={zone} version={version} />
            <p className="inline-flex items-center gap-1 text-sm text-ink-muted">
              Due dates turn overdue at midnight here, wherever you are. Times like &ldquo;published at&rdquo; show in your own device&apos;s time.
              <InfoPopover term="storeTime" />
            </p>
          </div>
        </div>
      ) : (
        <>
          <dl className="flex flex-col gap-3">
            <div>
              <dt className="text-sm text-ink-muted">Name</dt>
              <dd className="text-ink wrap-break-word">{name}</dd>
            </div>
            <div>
              <dt className="text-sm text-ink-muted">Time zone</dt>
              <dd className="inline-flex items-center gap-1 text-ink">
                {zoneLabel(zone)}
                <InfoPopover term="storeTime" />
              </dd>
            </div>
          </dl>
          <p className="mt-3 text-sm text-ink-muted">Your role can&apos;t change these.</p>
        </>
      )}
    </Card>
  );
}
