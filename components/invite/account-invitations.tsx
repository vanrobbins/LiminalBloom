// The Account page's "Invitations" section (0.7.2a spec 5.3): the full list, then the
// switch. Kept out of the page so the page stays one read of its data.

import { InvitationsSwitch } from "@/app/(app)/account/invitations-switch";
import { Card } from "@/components/ui/card";
import { ForMeList } from "@/components/invite/for-me-list";
import type { InvitationForMe } from "@/lib/invitations/for-me";

export function AccountInvitations({ rows, on }: { rows: InvitationForMe[]; on: boolean }) {
  return (
    <section id="invitations" aria-labelledby="invitations-heading" className="scroll-mt-20">
      <Card compact className="flex flex-col gap-3 text-sm">
        <h2 id="invitations-heading" className="text-lg font-semibold text-ink">
          Invitations
        </h2>
        {rows.length > 0 ? <ForMeList invitations={rows} /> : <p className="text-ink-muted">No invitations right now.</p>}
        <InvitationsSwitch initiallyOn={on} />
      </Card>
    </section>
  );
}
