// "AI this week" (0.8.7, ai.connect): the store week's requests, the tries the daily limit stopped (only when there are some),
// who used it most, and a link to the connection. Hidden unless AI is on, connected and used this week (shownCards).

import { Sparkles } from "lucide-react";
import Link from "next/link";

import { CARD_TITLE } from "@/lib/home/card-text";
import type { AiWeek } from "@/lib/home/types";

import { HomeCard } from "./home-card";
import { RowChevron } from "./row-chevron";

const LINK = "flex min-h-11 items-center justify-between gap-2 py-2 text-ink wrap-break-word motion-safe:active:bg-line-subtle";

export function AiWeekCard({ week }: { week: AiWeek }) {
  const { requests, stopped, top } = week;
  return (
    <HomeCard title={CARD_TITLE.ai} icon={Sparkles}>
      <ul className="flex flex-col divide-y divide-line-subtle">
        <li className="py-2 tabular-nums text-ink">
          {requests} {requests === 1 ? "request" : "requests"} this week
          {stopped > 0 ? ` · ${stopped} stopped by the daily limit` : ""}
        </li>
        {top ? <li className="py-2 text-sm text-ink-muted wrap-break-word">Most: {top.name} ({top.count})</li> : null}
        <li>
          <Link href="/store#ai" className={`${LINK} text-sm`}>
            AI connection
            <RowChevron />
          </Link>
        </li>
      </ul>
    </HomeCard>
  );
}
