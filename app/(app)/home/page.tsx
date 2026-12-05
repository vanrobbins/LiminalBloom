// Home (0.7.0.6 spec section 2): what needs this member in this store, as cards chosen by their
// switches, with product search on top. Any member may open it, so the guard is `requireMember`;
// what each card shows is decided in lib/home. The search is in the first chunk; the cards stream
// in behind one loader, inside a boundary so a failed read replaces only them.

import { Suspense } from "react";

import { CardsBoundary } from "@/components/home/cards-boundary";
import { HomeCards } from "@/components/home/home-cards";
import { HomeSearch } from "@/components/home/home-search";
import { PageHeader } from "@/components/shell/page-header";
import { Loader } from "@/components/ui/loader";
import { FloorVmToggle } from "@/components/home/floor-vm-toggle";
import { MyDayCard } from "@/components/home/my-day-card";
import { requireMember } from "@/lib/current-member";
import { myDayHub, type MyDayHub } from "@/lib/my-day/queries";
import { hubView } from "@/lib/my-day/view";
import { storeTimezone } from "@/lib/store-settings";
import { storeToday } from "@/lib/time/format";

export const dynamic = "force-dynamic";

// A failed My Day read must not take the Hub down: fall back to Floor, with no toggle.
async function softHub(member: Awaited<ReturnType<typeof requireMember>>): Promise<MyDayHub> {
  try {
    return await myDayHub(member);
  } catch (e) {
    console.error(e);
    const today = await storeTimezone(member.activeStoreId).then((z) => storeToday(z), () => "");
    return { today, window: "none", blocks: [], unscheduled: 0 };
  }
}

export default async function HomePage({ searchParams }: { searchParams: Promise<{ [key: string]: string | string[] | undefined }> }) {
  const member = await requireMember();
  // One small read before the first chunk: it decides the toggle, the search order and the lifted card (0.8.3 spec §4.5).
  const [hub, { view: viewParam }] = await Promise.all([softHub(member), searchParams]);
  const view = hubView(viewParam, hub.window);
  const lifted = view === "vm";
  return (
    <div className="mx-auto w-full max-w-2xl md:max-w-5xl">
      <PageHeader title="Hub" />
      {hub.window !== "none" ? <FloorVmToggle view={view} /> : null}
      {lifted ? (
        <div className="mb-6">
          <MyDayCard hub={hub} />
        </div>
      ) : null}
      <HomeSearch />
      <CardsBoundary>
        <Suspense
          fallback={
            <div className="min-h-64">
              <Loader label="Loading your store…" />
            </div>
          }
        >
          <HomeCards myDay={hub} lifted={lifted} />
        </Suspense>
      </CardsBoundary>
    </div>
  );
}
