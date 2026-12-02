// Each signed-in page's header (spec §3, council 10-10). On a phone it is the
// sticky top bar: back · title · search · avatar, and under the title the store line for
// someone in two or more stores. On tablet and desktop it is the page's own
// back link and big title; store, search and avatar stay in the rail or sidebar.

"use client";

import { ArrowLeft } from "lucide-react";
import Link from "next/link";

import { PaletteTrigger } from "@/components/palette/palette-trigger";

import { useShell } from "./shell-context";
import { StoreName } from "./store-menu";
import { UserMenu } from "./user-menu";

type PageHeaderProps = {
  title: string;
  back?: { href: string; label: string };
  /** 44 px icon buttons, beside the avatar on a phone. */
  actions?: React.ReactNode;
  /** A short line under the title, on its own row at every width, so a long hint never squeezes the title. */
  note?: React.ReactNode;
  /** Five or so actions would squeeze the title on a phone: they take their own row under it there, and stay beside it from md up. */
  actionsBelow?: boolean;
};

const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink";

export function PageHeader({ title, back, actions, note, actionsBelow = false }: PageHeaderProps) {
  const shell = useShell();
  const showStore = shell !== null && shell.stores.length > 1;
  // Focus order follows the screen: beside the title (before the search and avatar) unless the actions take their own row on a phone, where they come last.
  const actionsEl = actions ? (
    <div data-header-actions className={`flex shrink-0 items-center gap-1 ${actionsBelow ? `max-md:basis-full ${back ? "max-md:pl-12" : "max-md:pl-3"}` : ""}`}>
      {actions}
    </div>
  ) : null;

  return (
    <header
      data-page-header
      // On a phone it bleeds over <main>'s padding (px-4 pt-6) to sit flush at the top.
      className="sticky top-0 z-30 -mx-4 -mt-6 mb-4 flex flex-col border-b border-line-subtle bg-raised px-2 md:static md:mx-0 md:mt-0 md:mb-6 md:gap-2 md:border-0 md:bg-transparent md:px-0"
    >
      {back ? (
        <Link href={back.href} className={`hidden min-h-11 items-center self-start text-ink-muted underline-offset-4 hover:underline md:inline-flex ${FOCUS}`}>
          ← {back.label}
        </Link>
      ) : null}
      <div className={`flex min-h-14 items-center gap-1 md:min-h-0 md:gap-3 ${actionsBelow ? "max-md:flex-wrap" : ""}`}>
        {back ? (
          <Link href={back.href} aria-label={`Back to ${back.label}`} className={`inline-flex size-11 shrink-0 items-center justify-center rounded text-ink md:hidden ${FOCUS}`}>
            <ArrowLeft aria-hidden="true" strokeWidth={1.75} className="size-5" />
          </Link>
        ) : (
          <span aria-hidden="true" className="w-2 shrink-0 md:hidden" />
        )}
        <h1
          title={title}
          className="min-w-0 flex-1 truncate text-lg font-semibold tracking-tight text-ink md:overflow-visible md:whitespace-normal md:text-3xl md:wrap-break-word"
        >
          {title}
        </h1>
        {actionsBelow ? null : actionsEl}
        {shell ? (
          <div className="md:hidden">
            <PaletteTrigger />
          </div>
        ) : null}
        {shell ? (
          <div className="md:hidden">
            <UserMenu variant="sheet" user={shell.user} stores={shell.stores} activeStoreId={shell.activeStoreId} isPlatformAdmin={shell.isPlatformAdmin} helpReplies={shell.helpReplies} companyName={shell.companyName ?? null} />
          </div>
        ) : null}
        {actionsBelow ? actionsEl : null}
      </div>
      {note ? <p className={`pb-1 text-sm text-ink-muted md:px-0 ${back ? "pl-12" : "pl-3"}`}>{note}</p> : null}
      {showStore ? (
        <div className={`-mt-2 pb-1 md:hidden ${back ? "pl-12" : "pl-3"}`}>
          <StoreName variant="sheet" stores={shell.stores} activeStoreId={shell.activeStoreId} />
        </div>
      ) : null}
    </header>
  );
}
