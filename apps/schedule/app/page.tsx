// The schedule list: schedules you own and schedules shared with you.

import Link from "next/link";

import { listPlans } from "@liminal-bloom/scheduler/plans";
import { Button } from "@liminal-bloom/ui/button";

import { NewPlanSheet } from "@/components/new-plan-sheet";
import { PlanList } from "@/components/plan-list";
import { attachWaitingShares } from "@/lib/attach";
import { getDb } from "@/lib/db";
import { requireUser } from "@/lib/session";

export default async function Home() {
  const { user } = await requireUser("/");
  await attachWaitingShares(user);
  const plans = await listPlans(getDb(), user.id);
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-6 sm:px-6 sm:py-10">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight text-ink">Schedules</h1>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" asChild><Link href="/import">Import</Link></Button>
          <NewPlanSheet />
        </div>
      </div>
      <PlanList plans={plans.map((p) => ({ ...p, updatedAt: p.updatedAt.toISOString() }))} />
    </main>
  );
}
