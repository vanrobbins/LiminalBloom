// Store setup (0.8.9 spec §5.1): the steps a new store needs, each opening the real screen that does it. Done is read from
// the store's own data on every render; only skips are stored. Any member may open it (`requireMember`); a viewer sees only
// the steps their switches allow, and a Sales Associate runs no read at all.

import { PageHeader } from "@/components/shell/page-header";
import { SetupList } from "@/components/setup/setup-list";
import { requireMember } from "@/lib/current-member";
import { loadSetup } from "@/lib/setup/load";

const COUNT = ["No", "One", "Two", "Three", "Four", "Five", "Six"];

export const dynamic = "force-dynamic";

export default async function SetupPage() {
  const member = await requireMember();
  const progress = await loadSetup(member);
  const storeName = member.stores.find((s) => s.id === member.activeStoreId)?.name ?? "Your store";
  return (
    <div className="mx-auto w-full max-w-2xl">
      <PageHeader title={`Set up ${storeName}`} />
      {progress.steps.length > 0 ? (
        <p className="mb-4 text-ink-muted">
          {COUNT[progress.steps.length]} {progress.steps.length === 1 ? "step" : "steps"} to a working store. Skip any of them and come back from the Hub.
        </p>
      ) : null}
      <SetupList progress={progress} storeName={storeName} />
    </div>
  );
}
