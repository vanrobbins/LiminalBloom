// The Store panel (0.7.0.7 spec section 6): the store's name and time zone, who works there, and, by
// switch, the tools to change them. Every member can open it (`requireMember`); what a viewer is sent
// is decided by the reads (`peopleViewFor` sends emails and invitations only to `people.manage`), and
// every action checks its switch again. Roles and permissions is its own page, `/store/roles`. In a
// company store (0.7.1 6.6) the details name the company and region, and the People list starts with
// the region's regional managers.

import { InviteControl } from "@/components/people/invite-control";
import { PeopleScreen } from "@/components/people/people-screen";
import { PageHeader } from "@/components/shell/page-header";
import { EncryptionKeyCard } from "@/components/store/encryption-key-card";
import { RolesLink } from "@/components/store/roles-link";
import { peopleViewFor } from "@/lib/access/people";
import { can, requireMember } from "@/lib/current-member";
import { peopleInOrder } from "@/lib/access/people-view";
import { storeGroupOf } from "@/lib/companies/groups-read";
import { activeKeyLine, keyLineText } from "@/lib/keys/read";
import { readLastSeen } from "@/lib/presence/status";
import { storeSettingsFor } from "@/lib/store-settings";
import { DEFAULT_TIMEZONE } from "@/lib/time/zones";

import { StoreDetails, type PartOf, type StoreGroups } from "./store-details";

export const dynamic = "force-dynamic";

export default async function StorePage() {
  const member = await requireMember();
  const [settings, view] = await Promise.all([storeSettingsFor(member.activeStoreId), peopleViewFor(member)]);
  // When each person was last seen, for the ones who turn out not to be here now; people never seen are left out.
  // The key line is for a store.settings holder only (spec 0.7.8 5.3); anyone else never has it read.
  const zone = settings?.timezone ?? DEFAULT_TIMEZONE;
  const keyLine = can(member, "store.settings") ? await activeKeyLine(member.activeStoreId) : null;
  const lastSeen = await readLastSeen(peopleInOrder(view.groups).map((p) => p.userId));
  const active = member.stores.find((store) => store.id === member.activeStoreId);
  const storeName = active?.name ?? "Your store";
  // A company store shows its volume group and climate, read-only (0.7.4 spec 5.2); a standalone store shows nothing.
  const mine = active?.companyId ? await storeGroupOf(active.companyId, member.activeStoreId) : undefined;
  const groups: StoreGroups | null = mine ? { volume: mine.volumeGroupName, climate: mine.climate, climateOverridden: mine.climateOverridden, regionName: active?.regionName ?? null } : null;
  const partOf: PartOf | null = active?.companyName ? { company: active.companyName, region: active.regionName ?? null, href: member.company ? "/company" : null } : null;

  return (
    <div className="mx-auto w-full max-w-2xl">
      <PageHeader
        title="Store"
        actions={view.assignable.length > 0 ? <InviteControl roles={view.assignable} /> : null}
        note={view.assignable.length > 0 && !view.hasStoreManager ? "No Store Manager yet." : null}
      />
      <StoreDetails name={storeName} zone={zone} version={settings?.version ?? 0} canManage={can(member, "store.settings")} partOf={partOf} groups={groups} />
      {can(member, "store.settings") ? <EncryptionKeyCard version={keyLine?.version ?? null} line={keyLine ? keyLineText(keyLine, zone) : null} /> : null}
      {can(member, "roles.manage") ? <RolesLink /> : null}
      <PeopleScreen view={view} storeName={storeName} storeId={member.activeStoreId} lastSeen={Object.fromEntries([...lastSeen].map(([id, at]) => [id, at.toISOString()]))} />
    </div>
  );
}
