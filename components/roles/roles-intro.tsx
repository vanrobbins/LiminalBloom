// The lines under the Roles screen's title (spec 0.7, 4.8 part 2; 0.7.1d 5.1): what a permission and a rank are on the
// store's screen; what a company-wide role is on the company's (and, without company.roles, that it is read-only).

import { InfoPopover } from "@/components/ui/info-popover";
import type { RolesView } from "@/lib/access/roles-view";

export function RolesIntro({ wide }: { wide: RolesView["wide"] }) {
  if (wide) {
    return (
      <>
        {wide.canEdit ? null : <p className="mb-1 font-medium text-ink">View only</p>}
        <p className="mb-4 text-ink-muted">
          {wide.canEdit
            ? "A company-wide role is the same in every store of the company, in the same order. Each store's own roles stay its own."
            : "These roles are the same in every store of the company. Owners and corporate admins change them."}
        </p>
      </>
    );
  }
  return (
    <>
      <p className="mb-4 inline-flex items-center gap-1 text-ink-muted">
        Every role can view the store: search products and see the map and published planograms.
        <InfoPopover term="permission" />
      </p>
      <p className="mb-4 inline-flex items-center gap-1 text-ink-muted">
        Roles are listed from the highest rank down. A role can manage only roles ranked below it.
        <InfoPopover term="rank" />
      </p>
    </>
  );
}
