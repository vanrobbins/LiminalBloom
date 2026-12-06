// /request-company (spec 0.7.1 5.1): ask Liminal Bloom for a company. Guards with requireSignedIn, like Help: a
// person with no store needs it most, so it draws the bare card for them and the shell's page for a member. An
// owner is told to hand the company off first; a waiting request shows with Withdraw instead of the form.

import Link from "next/link";

import { RequestCard } from "@/components/company-request/request-card";
import { RequestForm } from "@/components/company-request/request-form";
import { HelpFrame } from "@/components/help/help-frame";
import { requestCardFor, standingCompanyOf } from "@/lib/companies/request-reads";
import { upgradeContext } from "@/lib/companies/request-upgrade";
import { UPGRADE_TWO_FACTOR, upgradeBlockText, upgradeIntro, upgradeTitle } from "@/lib/companies/request-upgrade-text";
import { requireSignedIn } from "@/lib/current-member";

export const dynamic = "force-dynamic";

export default async function RequestCompanyPage({ searchParams }: { searchParams: Promise<{ store?: string }> }) {
  const { store } = await searchParams;
  const current = await requireSignedIn(store ? `/request-company?store=${encodeURIComponent(store)}` : "/request-company");
  const [card, standing, upgrade] = await Promise.all([requestCardFor(current.user.id), standingCompanyOf(current.user.id), store ? upgradeContext(current.user.id, store) : null]);
  // "Make this store a company" (0.8.10): the page is about one of the person's own stores; a store id that is not theirs is ignored.
  // A person who still needs two-step sign-in cannot ask to own a company; a paused store comes back from upgradeContext as blocked.
  const block = upgrade ? (current.kind === "needs-two-factor" ? ({ reason: "two-factor" } as const) : upgrade.block) : null;
  const target = upgrade && store ? { storeId: store, storeName: upgrade.name } : undefined;
  return (
    <HelpFrame kind={current.kind} title={target ? upgradeTitle(target.storeName) : "Request a company"} back={current.kind === "member" ? { href: "/account", label: "Account" } : undefined}>
      {block && !(card?.status === "pending") ? (
        <p className="text-ink">{upgradeBlockText(block)}</p>
      ) : standing?.role === "owner" ? (
        <p className="text-ink">
          You own {standing.name}. Hand it to a corporate admin first.{" "}
          <Link href="/company#ownership" className="text-ink underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink">
            Go to Ownership
          </Link>
        </p>
      ) : card?.status === "pending" ? (
        <RequestCard card={card} onRequestPage />
      ) : (
        <>
          {card ? <RequestCard card={card} onRequestPage /> : null}
          {target ? (
            <div className="flex flex-col gap-2 text-ink">
              <p>{upgradeIntro(target.storeName)}</p>
              <p>{UPGRADE_TWO_FACTOR}</p>
            </div>
          ) : null}
          <RequestForm currentCompany={standing?.name ?? null} upgrade={target} />
        </>
      )}
    </HelpFrame>
  );
}
