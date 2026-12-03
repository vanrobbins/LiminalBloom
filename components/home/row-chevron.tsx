// The trailing cue on a Home card row that is a link (ui-pass T-35): the row looks tappable, not like static text.

import { ChevronRight } from "lucide-react";

export function RowChevron() {
  return <ChevronRight aria-hidden="true" data-row-chevron strokeWidth={1.75} className="size-4 shrink-0 text-ink-muted" />;
}
