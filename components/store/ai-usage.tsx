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
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-96 text-sm">
            <thead>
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
            <tbody className="divide-y divide-line-subtle tabular-nums">
              {usage.people.map((p) => (
                <tr key={p.userId ?? "former"}>
                  <th scope="row" className="py-2 pr-3 text-left font-normal text-ink wrap-break-word">
                    {p.name}
                  </th>
                  <td className="px-2 py-2 text-right">{p.week}</td>
                  <td className="px-2 py-2 text-right">{p.month}</td>
                  <td className="px-2 py-2 text-right">{tokenText(p.tokensMonth)}</td>
                  <td className="py-2 pl-2 text-right">{p.share}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </section>
  );
}
