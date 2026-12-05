// The two lists on the home page: schedules you own and schedules shared with you. A row opens the schedule; an
// owner's row also has Rename and Delete. Dates are formatted in the viewer's own zone on the client.

"use client";

import Link from "next/link";
import { useState } from "react";

import type { PlanRole } from "@liminal-bloom/scheduler/plans";
import { Button } from "@liminal-bloom/ui/button";

import { DeletePlanDialog } from "./delete-plan-dialog";
import { RenameSheet } from "./rename-sheet";

export type PlanRow = { id: string; name: string; timeZone: string; days: number; role: PlanRole; updatedAt: string; version: number };

const ROLE: Record<PlanRole, string> = { owner: "Owner", editor: "Can edit", viewer: "Can view" };
const updated = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

function Row({ plan }: { plan: PlanRow }) {
  const [renaming, setRenaming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const mine = plan.role === "owner";
  return (
    <li className="flex flex-col gap-2 rounded-lg border border-line bg-raised p-3 sm:flex-row sm:items-center sm:justify-between">
      <Link href={`/s/${plan.id}`} className="flex min-h-11 min-w-0 flex-1 flex-col justify-center gap-1 rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink">
        <span className="truncate text-base font-medium text-ink">{plan.name}</span>
        <span className="text-sm text-ink-muted">
          {plan.days === 1 ? "1 day" : `${plan.days} days`} · {ROLE[plan.role]} · Updated {updated(plan.updatedAt)}
        </span>
      </Link>
      {mine ? (
        <div className="flex gap-2">
          <Button variant="secondary" aria-label={`Rename ${plan.name}`} onClick={() => setRenaming(true)}>
            Rename
          </Button>
          <Button variant="quiet-danger" aria-label={`Delete ${plan.name}`} onClick={() => setDeleting(true)}>
            Delete
          </Button>
          {renaming ? <RenameSheet id={plan.id} name={plan.name} timeZone={plan.timeZone} version={plan.version} open onOpenChange={setRenaming} /> : null}
          {deleting ? <DeletePlanDialog id={plan.id} name={plan.name} open onOpenChange={setDeleting} /> : null}
        </div>
      ) : null}
    </li>
  );
}

function Section({ title, plans, empty }: { title: string; plans: PlanRow[]; empty: string }) {
  return (
    <section aria-label={title} className="flex flex-col gap-3">
      <h2 className="text-lg font-semibold text-ink">{title}</h2>
      {plans.length === 0 ? (
        <p className="text-sm text-ink-muted">{empty}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {plans.map((plan) => (
            <Row key={plan.id} plan={plan} />
          ))}
        </ul>
      )}
    </section>
  );
}

export function PlanList({ plans }: { plans: PlanRow[] }) {
  return (
    <div className="flex flex-col gap-8">
      <Section title="Your schedules" plans={plans.filter((p) => p.role === "owner")} empty="You have no schedules yet. Create one to start planning." />
      <Section title="Shared with you" plans={plans.filter((p) => p.role !== "owner")} empty="Nothing has been shared with you yet." />
    </div>
  );
}
