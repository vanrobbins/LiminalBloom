// The frame around every signed-in page (§5.2). Three forms, all rendered,
// and CSS picks one: under 768 px each page's PageHeader is the top bar, with bottom tabs;
// 768-1023 px an icon rail; 1024 px and up a sidebar. Choosing in CSS rather than measuring
// the screen in JavaScript means the right form is there on the first paint,
// with nothing to swap after hydration. The others are display:none, so the
// keyboard and screen readers only ever meet one.

import { definitionsLocked } from "@/lib/catalog/definitions-locked";
import type { Member } from "@/lib/current-member";

import { OwnStatusProvider } from "@/components/presence/own-status";
import { CommandPalette } from "@/components/palette/command-palette";

import { PaletteTrigger } from "@/components/palette/palette-trigger";

import { NavLinks } from "./nav-links";
import { ShellProvider } from "./shell-context";
import { StoreName } from "./store-menu";
import { UserMenu } from "./user-menu";

export function AppShell({ member, children }: { member: Member; children: React.ReactNode }) {
  const { user, stores, activeStoreId, switches, isPlatformAdmin, helpReplies } = member;
  const companyName = member.company?.name ?? null;

  return (
    <ShellProvider value={{ stores, activeStoreId, user: { id: user.id, name: user.name, email: user.email }, switches, isPlatformAdmin, helpReplies, companyName, definitionsLocked: definitionsLocked(member), scheduleAppUrl: process.env.SCHEDULE_APP_URL ?? null, companyCatalog: member.company?.switches.includes("company.catalog") ?? false }}>
      <OwnStatusProvider initial={member.ownStatus ?? { status: "online", statusText: null }}>
      <div className="flex flex-1 flex-col bg-surface md:flex-row">
        <a
          href="#content"
          className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:inline-flex focus:min-h-11 focus:items-center focus:rounded focus:border focus:border-line focus:bg-raised focus:px-4 focus:text-ink"
        >
          Skip to content
        </a>

        {/* Tablet: a rail with labelled icons. */}
        <aside className="sticky top-0 hidden h-dvh w-20 shrink-0 flex-col items-center gap-4 border-r border-line-subtle bg-raised py-4 md:flex lg:hidden">
          <StoreName variant="initials" stores={stores} activeStoreId={activeStoreId} />
          <PaletteTrigger />
          <NavLinks variant="rail" />
          <div className="mt-auto">
            <UserMenu variant="rail" user={user} stores={stores} activeStoreId={activeStoreId} isPlatformAdmin={isPlatformAdmin} helpReplies={helpReplies} companyName={companyName} />
          </div>
        </aside>

        {/* Desktop: the full sidebar. */}
        <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col gap-6 border-r border-line-subtle bg-raised p-4 lg:flex">
          <p className="flex items-center gap-2 px-3 pt-2 font-semibold tracking-tight text-ink">
            <span aria-hidden="true" className="text-brand-strong">
              &#10052;
            </span>
            liminal bloom
          </p>
          {/* Search sits beside the store it searches (11-22, Van). */}
          <div className="flex items-center gap-2">
            <div className="min-w-0 flex-1">
              <StoreName variant="name" stores={stores} activeStoreId={activeStoreId} />
            </div>
            <PaletteTrigger />
          </div>
          <NavLinks variant="sidebar" />
          <div className="mt-auto">
            <UserMenu variant="sidebar" user={user} stores={stores} activeStoreId={activeStoreId} isPlatformAdmin={isPlatformAdmin} helpReplies={helpReplies} companyName={companyName} />
          </div>
        </aside>

        {/* Bottom padding keeps the last row clear of the phone's tabs. */}
        <main
          id="content"
          tabIndex={-1}
          className="min-w-0 flex-1 px-4 pt-6 pb-28 outline-none md:px-8 md:py-10"
        >
          {/* Each page sets its own width: reading pages a column, the map the full area. */}
          {children}
        </main>

        <NavLinks variant="tabs" />

        {/* One palette for every trigger and shortcut; its open state is the shell's "palette" sheet. */}
        <CommandPalette />
      </div>
      </OwnStatusProvider>
    </ShellProvider>
  );
}
