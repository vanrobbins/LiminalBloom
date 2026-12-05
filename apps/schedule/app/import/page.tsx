// Import Electron schedule files: pick a schedule you can edit (or a new one), check each file's day, import.

import Link from "next/link";

import { listPlans } from "@liminal-bloom/scheduler/plans";

import { ImportScreen } from "@/components/import-screen";
import { getDb } from "@/lib/db";
import { requireUser } from "@/lib/session";

export default async function ImportPage() {
  const { user } = await requireUser("/import");
  const plans = (await listPlans(getDb(), user.id)).filter((p) => p.role !== "viewer");
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-6 sm:px-6 sm:py-10">
      <div className="flex flex-wrap items-center gap-3">
        <Link href="/" className="inline-flex min-h-11 items-center text-sm text-ink-muted underline-offset-4 hover:underline">All schedules</Link>
        <h1 className="text-2xl font-semibold tracking-tight text-ink">Import schedules</h1>
      </div>
      <ImportScreen plans={plans.map((p) => ({ id: p.id, name: p.name }))} />
    </main>
  );
}
