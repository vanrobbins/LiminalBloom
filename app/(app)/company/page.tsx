// /company (spec 0.7.1 6.1, 6.2): the company's details, regions, stores and recent changes. The guard is
// requireCompanyPerson: a person with a company role, in a store or (company-only) with none yet; everyone else
// is sent where they belong. Each section gets only what its company switch lets the viewer do, and the reads
// scope a regional manager to their own region; every action checks its switch again. People and invitations
// need company.people; Ownership is the owner's alone (a fact on the company, not a switch).

import { CatalogSection } from "@/components/company/catalog-section";
import { CompanyFrame } from "@/components/company/company-frame";
import { OwnershipSection } from "@/components/company/ownership-section";
import { PeopleSection } from "@/components/company/people-section";
import { DetailsSection } from "@/components/company/details-section";
import { RecentSection } from "@/components/company/recent-section";
import { RegionsSection } from "@/components/company/regions-section";
import { RolesSection } from "@/components/company/roles-section";
import { StoresSection } from "@/components/company/stores-section";
import { VolumeSection } from "@/components/company/volume-section";
import { WeeklyLogsSection } from "@/components/company/weekly-logs-section";
import { companyRole } from "@/lib/access/company-roles";
import { listRegionClimates, listStoreGroups, listVolumeGroups } from "@/lib/companies/groups-read";
import { requireCompanyPerson } from "@/lib/companies/guard";
import { assignableRoles, companyPeople } from "@/lib/companies/people-read";
import { companyView } from "@/lib/companies/queries";
import { recentChanges } from "@/lib/companies/recent";
import { wideRolesSummary } from "@/lib/companies/wide-roles-view";
import { commonZone, lastFullWeek, weekChoices } from "@/lib/stock/week";
import { weeklyLogs } from "@/lib/stock/weekly-logs";
import { DEFAULT_TIMEZONE } from "@/lib/time/zones";

export const dynamic = "force-dynamic";

export default async function CompanyPage() {
  const person = await requireCompanyPerson();
  const { company } = person;
  const can = (wanted: (typeof company.switches)[number]) => company.switches.includes(wanted);
  const [view, wide, recent, people, volumes, storeGroups, regionClimates] = await Promise.all([companyView(company), wideRolesSummary(company.id), can("company.people") ? recentChanges(company) : null, can("company.people") ? companyPeople(company, person.user.id) : null, listVolumeGroups(company.id), listStoreGroups(company.id), listRegionClimates(company.id)]);
  // Weekly logs: who sent a week's stock log (last full week first); a regional manager reads their region's stores only ("" reads none).
  // The week is the one most stores are in: read once for the default zone's, again if the stores' own common zone is on another.
  const logRegion = company.role === "regional_manager" ? (company.regionId ?? "") : null;
  let logWeek = lastFullWeek(DEFAULT_TIMEZONE);
  let logs = can("company.stock") ? await weeklyLogs(company.id, logRegion, logWeek) : null;
  if (logs) {
    const own = lastFullWeek(commonZone(logs.map((r) => r.zone)));
    if (own !== logWeek) {
      logWeek = own;
      logs = await weeklyLogs(company.id, logRegion, logWeek);
    }
  }
  const roles = assignableRoles(company.role);
  // A regional manager sees only their own region's stores (companyView already limits them).
  const shownIds = new Set(view.stores.map((s) => s.id));
  const shownStoreGroups = storeGroups.filter((g) => shownIds.has(g.storeId));
  const regions = view.regions.map(({ id, name }) => ({ id, name }));

  return (
    <CompanyFrame kind={person.kind} title={view.name}>
      <DetailsSection name={view.name} ownerName={view.ownerName} roleName={companyRole(company.role).name} regionName={company.regionName} canRename={can("company.settings")} />
      <RegionsSection regions={view.regions} canEdit={can("company.structure")} climates={Object.fromEntries(regionClimates.map((r) => [r.id, r.climate]))} />
      <VolumeSection groups={volumes} canEdit={can("company.structure")} />
      <StoresSection stores={view.stores} regions={view.regions} canEdit={can("company.structure")} activeStoreId={person.activeStoreId} storeGroups={shownStoreGroups} volumes={volumes} />
      {logs ? <WeeklyLogsSection rows={logs} week={logWeek} weeks={weekChoices(commonZone(logs.map((r) => r.zone)))} /> : null}
      <RolesSection roles={wide.roles} stores={wide.stores} canEdit={can("company.roles")} hasStore={person.kind === "member"} />
      <CatalogSection canEdit={can("company.catalog")} hasStore={person.kind === "member"} />
      {people ? <PeopleSection people={people.people} invitations={people.invitations} roles={roles} regions={regions} /> : null}
      {people && company.role === "owner" ? (
        <OwnershipSection companyName={view.name} admins={people.people.filter((p) => p.role === "corporate_admin").map((p) => ({ userId: p.userId, name: p.name }))} version={people.version} roles={roles} regions={regions} />
      ) : null}
      {recent ? <RecentSection changes={recent} /> : null}
    </CompanyFrame>
  );
}
