// /company's Roles (spec 0.7.1d, 5.1): how many company-wide roles there are and where they are used, with the way to
// /company/roles: "Manage roles" with company.roles, "View roles" without it.

import Link from "next/link";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function RolesSection({ roles, stores, canEdit, hasStore }: { roles: number; stores: number; canEdit: boolean; hasStore: boolean }) {
  return (
    <Card compact role="region" aria-labelledby="company-roles-heading">
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <h2 id="company-roles-heading" className="text-lg font-semibold text-ink">
            Roles
          </h2>
          <p className="text-ink-muted">
            {roles === 0 ? "Each store keeps its own roles" : `${plural(roles, "company-wide role")} · used in ${plural(stores, "store")}`}
          </p>
        </div>
        {hasStore ? (
          <Button asChild variant="secondary">
            <Link href="/company/roles">{canEdit ? "Manage roles" : "View roles"}</Link>
          </Button>
        ) : null}
      </div>
    </Card>
  );
}
