// The usage block inside the AI connection card (0.8.7 spec §4.2): the store week and month, tokens this month, tries the daily limit
// stopped, and a person list for the month. The word "token" lives only here.

import type { AiUsage as Usage } from "@/lib/ai/usage";

const requests = (n: number) => `${n} ${n === 1 ? "request" : "requests"}`;

/** 12400 as "12.4k"; under a thousand as it is. */
export function tokenText(n: number): string {
  if (n < 1000) return String(n);
  const k = Math.round(n / 100) / 10;
  return `${k >= 100 ? Math.round(k) : k}k`;
}

// Phone: a labelled cell (the label from data-label, hidden from sm up where the column header says it). sm up: a table cell.
const CELL = "text-left before:block before:text-xs before:text-ink-muted before:content-[attr(data-label)] sm:table-cell sm:px-2 sm:py-2 sm:text-right sm:before:hidden";

export function AiUsage({ usage }: { usage: Usage }) {
  return (
    <section aria-labelledby="ai-usage-heading" className="mt-4 border-t border-line-subtle pt-4">
      <h3 id="ai-usage-heading" className="text-base font-semibold text-ink">
        Usage
      </h3>
      <p className="mt-1 tabular-nums text-ink">
        This week {requests(usage.week)} · This month {requests(usage.month)}
      </p>
      <p className="text-sm tabular-nums text-ink-muted">{tokenText(usage.tokensMonth)} tokens this month</p>
      {usage.cappedMonth > 0 ? (
        <p className="text-sm tabular-nums text-ink-muted">
          {usage.cappedMonth} {usage.cappedMonth === 1 ? "try" : "tries"} stopped by the daily limit this month
        </p>
      ) : null}
      {usage.people.length > 0 ? (
        <div className="mt-3">
          {/* On a phone each person is a block: the name, then four labelled numbers. From sm up it is a table. */}
          <table className="block w-full text-sm sm:table">
            <thead className="sr-only sm:not-sr-only sm:table-header-group">
              <tr className="text-left text-ink-muted">
                <th scope="col" className="py-1 pr-3 font-normal">
                  Person
                </th>
                <th scope="col" className="px-2 py-1 text-right font-normal">
                  This week
                </th>
                <th scope="col" className="px-2 py-1 text-right font-normal">
                  This month
                </th>
                <th scope="col" className="px-2 py-1 text-right font-normal">
                  Tokens this month
                </th>
                <th scope="col" className="py-1 pl-2 text-right font-normal">
                  Share
                </th>
              </tr>
            </thead>
            <tbody className="block divide-y divide-line-subtle tabular-nums sm:table-row-group">
              {usage.people.map((p) => (
                <tr key={p.userId ?? "former"} className="grid grid-cols-4 gap-x-2 py-2 sm:table-row sm:py-0">
                  <th scope="row" className="col-span-4 text-left font-normal text-ink wrap-break-word sm:table-cell sm:py-2 sm:pr-3">
                    {p.name}
                  </th>
                  <td data-label="Week" className={CELL}>{p.week}</td>
                  <td data-label="Month" className={CELL}>{p.month}</td>
                  <td data-label="Tokens" className={CELL}>{tokenText(p.tokensMonth)}</td>
                  <td data-label="Share" className={`${CELL} sm:pr-0`}>{p.share}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </section>
  );
}
