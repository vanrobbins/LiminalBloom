// The public planogram page (0.7.6 spec 4.3): outside the (app) shell, no session. Reached only through the Worker.
// Next's pages cannot set a status, so: refused or unusable -> notFound() (404, app/s/[token]/not-found.tsx);
// gate closed (production without the secret) -> a plain message, which cannot carry 503 from a page (the image
// route does return 503). Cache-Control: private, no-store comes from next.config.ts headers for /s/:token.

import { LegalLinks } from "@liminal-bloom/ui/legal-links";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { after } from "next/server";

import { SharedPlanogramView } from "@/components/planograms/shared-planogram-view";
import { gateOpen } from "@/lib/share/gate";
import { lookShareLink, touchShareLink } from "@/lib/share/lookup";
import { sharedPlanogram } from "@/lib/share/shared-view";
import { storeTimezone } from "@/lib/store-settings";

export const dynamic = "force-dynamic";

// The secret is in the path: keep the page out of search results and never send it on as a referrer.
export const metadata: Metadata = { title: "Shared planogram", robots: { index: false, follow: false }, referrer: "no-referrer" };

// In the store's zone, as the printable block under the header is, so the two never name different days.
const day = (iso: string | Date, timeZone: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone });

export default async function SharedPage({ params }: { params: Promise<{ token: string }> }) {
  const gate = gateOpen(await headers());
  if (gate === "closed") {
    return (
      <main className="mx-auto flex min-h-dvh max-w-md items-center px-4">
        <p className="text-center text-base text-ink">Sharing is unavailable right now.</p>
      </main>
    );
  }
  if (gate === "refused") notFound();

  const { token } = await params;
  const link = await lookShareLink(token);
  if (!link) notFound();
  const view = await sharedPlanogram(link);
  if (!view) notFound();
  const timeZone = await storeTimezone(link.storeId);
  // The count is a nicety: a failed write never blocks the page, and only the link id is logged. `after` keeps the
  // function alive until the write ends (a bare promise can be frozen with the function once the stream closes).
  after(() => touchShareLink(link.linkId).catch((error) => console.error("Could not count a share link open", link.linkId, error)));

  return (
    <main data-print-root className="mx-auto flex max-w-5xl flex-col gap-4 px-4 py-6">
      <header data-print-hidden className="flex flex-col gap-1 print:hidden">
        <h1 className="text-xl font-semibold text-ink">
          {[view.storeName, view.fixtureName].join(" · ")} · Version {view.version}, {day(view.publishedAt, timeZone)}
        </h1>
        <p className="text-sm text-ink-muted">
          Shared by {link.createdByName} · link ends {day(link.expiresAt, timeZone)}
        </p>
      </header>
      <SharedPlanogramView token={token} view={view} timeZone={timeZone} now={new Date().toISOString()} />
      {/* Absolute: this page is also served from the share host, which has no /privacy of its own. */}
      <LegalLinks base={process.env.BETTER_AUTH_URL ?? ""} className="print:hidden" />
    </main>
  );
}
