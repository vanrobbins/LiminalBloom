// "Privacy · Terms · Security" (0.8.10.5): the three legal pages as a quiet row, 44 px tall to tap. `base` is the origin
// to point at when the page is not on liminalbloom.app itself (the schedule app, the share pages); empty means this site.

const LINKS = [
  { href: "/privacy", label: "Privacy" },
  { href: "/terms", label: "Terms" },
  { href: "/security", label: "Security" },
] as const;

export function LegalLinks({ base = "", className = "" }: { base?: string; className?: string }) {
  const origin = base.replace(/\/+$/, "");
  return (
    <nav aria-label="Legal" className={`flex flex-wrap items-center justify-center text-sm text-ink-muted ${className}`.trim()}>
      {LINKS.map((link, index) => (
        <span key={link.href} className="flex items-center">
          {index > 0 ? (
            <span aria-hidden="true" className="px-1">
              &middot;
            </span>
          ) : null}
          <a href={`${origin}${link.href}`} className="inline-flex min-h-11 items-center px-2 underline-offset-4 hover:underline">
            {link.label}
          </a>
        </span>
      ))}
    </nav>
  );
}
