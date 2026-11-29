// /company/roles (spec 0.7.1d, 5.1): the roles every store of the company shares, in ladder order. The guard is
// requireCompanyPerson, as /company's; editing needs company.roles (owner, corporate admin), a regional manager
// sees the same list read-only. A company person with no store has no shell for the editor, so goes back to /company.
// Every action checks the switch again.

import { redirect } from "next/navigation";

import { WideRolesScreen } from "@/components/company/wide-roles-screen";
import { requireCompanyPerson } from "@/lib/companies/guard";
import { companyRolesView } from "@/lib/companies/wide-roles-view";

export const dynamic = "force-dynamic";

export default async function CompanyRolesPage() {
  const person = await requireCompanyPerson();
  if (person.kind === "company-only") redirect("/company");
  return <WideRolesScreen view={await companyRolesView(person)} />;
}
