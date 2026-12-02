// Print pages (0.7.6 spec §6.2): signed in, but no app shell, so the page is only what goes on paper. Each page still
// calls requireMember() itself; a layout is not re-run when someone moves between pages (lib/current-member.ts).

import { requireMember } from "@/lib/current-member";

export default async function PrintLayout({ children }: { children: React.ReactNode }) {
  await requireMember();
  return (
    <div data-print-root className="mx-auto w-full max-w-[11in] bg-surface px-4 py-4 text-ink">
      {children}
    </div>
  );
}
