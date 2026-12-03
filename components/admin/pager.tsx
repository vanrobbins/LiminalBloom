// Previous / Next for a paged admin list (/admin/stores). Plain links, so paging works without script and keeps the
// search text. "Page N of M" reads between them; a link that has nowhere to go is left out, not disabled.

import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";

const LINK = "inline-flex min-h-11 min-w-11 items-center gap-1 rounded-md px-2 text-ink underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink";

export function Pager({ base, q, page, pages }: { base: string; q: string; page: number; pages: number }) {
  if (pages <= 1) return null;
  const href = (p: number) => {
    const params = new URLSearchParams();
    if (q) params.set("q", q);
    if (p > 1) params.set("page", String(p));
    const qs = params.toString();
    return qs ? `${base}?${qs}` : base;
  };
  return (
    <nav aria-label="Pages" className="flex items-center justify-between gap-3">
      {page > 1 ? (
        <Link href={href(page - 1)} className={LINK}>
          <ChevronLeft aria-hidden="true" strokeWidth={1.75} className="size-4" />
          Previous
        </Link>
      ) : (
        <span className="min-h-11 min-w-11" />
      )}
      <p className="text-ink-muted tabular-nums">{`Page ${page} of ${pages}`}</p>
      {page < pages ? (
        <Link href={href(page + 1)} className={LINK}>
          Next
          <ChevronRight aria-hidden="true" strokeWidth={1.75} className="size-4" />
        </Link>
      ) : (
        <span className="min-h-11 min-w-11" />
      )}
    </nav>
  );
}
