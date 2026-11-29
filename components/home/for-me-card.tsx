// "Invitations for you" (0.7.2a spec 5.2): invitations sent to this account, with Accept and
// Decline. First on Home, and about the person rather than the store, so no switch gates it.

import { Mail } from "lucide-react";

import { ForMeList } from "@/components/invite/for-me-list";
import type { InvitationForMe } from "@/lib/invitations/for-me";

import { HomeCard } from "./home-card";

const SHOWN = 5;

export function ForMeCard({ rows }: { rows: InvitationForMe[] }) {
  return (
    <HomeCard title="Invitations for you" icon={Mail} seeAll={rows.length > SHOWN ? { href: "/account#invitations", page: "invitations", more: rows.length - SHOWN } : undefined} className="md:col-span-2">
      <ForMeList invitations={rows} limit={SHOWN} />
    </HomeCard>
  );
}
