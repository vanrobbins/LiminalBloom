// The schedule app's header: the app name, a link back to Liminal Bloom, and the account menu (Sign out).
// Server-rendered; the menu is a native <details>, so it needs no client code.

type HeaderUser = { name: string; email: string };

export function SiteHeader({ user, liminalBloomHref }: { user: HeaderUser; liminalBloomHref: string }) {
  return (
    <header className="flex items-center justify-between gap-3 border-b border-line bg-surface px-4 py-2">
      <div className="flex items-center gap-4">
        <span className="whitespace-nowrap text-base font-medium text-ink"><span className="max-sm:sr-only">Liminal Bloom </span>Schedules</span>
        <a href={liminalBloomHref} className="inline-flex min-h-11 items-center whitespace-nowrap text-sm text-ink-muted underline-offset-4 hover:underline">
          Liminal Bloom
        </a>
      </div>
      <details className="relative">
        <summary
          aria-label="Account menu"
          className="flex min-h-11 min-w-11 cursor-pointer list-none items-center justify-center rounded-full border border-line-strong bg-raised text-sm font-medium text-ink [&::-webkit-details-marker]:hidden"
        >
          <span aria-hidden="true">{(Array.from(user.name.trim() || user.email)[0] ?? "").toUpperCase()}</span>
        </summary>
        <div className="absolute right-0 z-10 mt-2 flex w-64 flex-col gap-2 rounded-lg border border-line bg-raised p-3 shadow-sm">
          <p className="truncate text-sm font-medium text-ink">{user.name}</p>
          <p className="truncate text-sm text-ink-muted">{user.email}</p>
          <form method="post" action="/sign-out">
            <button type="submit" className="flex min-h-11 w-full items-center rounded-md px-3 text-left text-sm text-ink hover:bg-surface">
              Sign out
            </button>
          </form>
        </div>
      </details>
    </header>
  );
}
