// "Weekly stock log" (0.8.5, stock.report): shown when the last full week has no log yet.
// One link to upload it; the week is named by its Monday so the store knows which log is due.

import { FileSpreadsheet } from "lucide-react";
import Link from "next/link";

import { CARD_TITLE } from "@/lib/home/card-text";
import type { StockLogDue } from "@/lib/home/types";
import { weekStartLabel } from "@/lib/stock/week";

import { HomeCard } from "./home-card";
import { RowChevron } from "./row-chevron";

const LINK = "flex min-h-11 items-center justify-between gap-2 py-2 text-ink wrap-break-word motion-safe:active:bg-line-subtle";

export function StockLogCard({ stockLog }: { stockLog: StockLogDue }) {
  return (
    <HomeCard title={CARD_TITLE.stockLog} icon={FileSpreadsheet}>
      <p className="text-ink">Last week&apos;s log isn&apos;t in yet.</p>
      <p className="text-sm text-ink-muted">{`Week of Mon, ${weekStartLabel(stockLog.week)}`}</p>
      <ul className="mt-1 flex flex-col">
        <li>
          <Link href="/products/stock-log" className={LINK}>
            Upload the log
            <RowChevron />
          </Link>
        </li>
      </ul>
    </HomeCard>
  );
}
