// An empty day for an editor (spec §6.3): "No VM time on Tue, Dec 9." with Start blank, or Copy from… one of the last
// days that have a schedule (Blocks too is off by default: tasks are dated work, so links never copy).

"use client";

import { useState } from "react";

import { Button } from "@liminal-bloom/ui/button";

import { dayLabel } from "../time";
import { useScheduleHost } from "./host";
import { dayExists, SCHEDULE_WORDS } from "./words";

export type RecentDay = { id: string; day: string };
type NewDayPanelProps = { date: string; recent: readonly RecentDay[]; onCreated: () => void };

export function NewDayPanel({ date, recent, onCreated }: NewDayPanelProps) {
  const { createDay } = useScheduleHost().actions;
  const sources = recent.filter((r) => r.day !== date);
  const [copying, setCopying] = useState(false);
  const [from, setFrom] = useState(sources[0]?.id ?? "");
  const [blocksToo, setBlocksToo] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function create(copyFrom?: string) {
    setBusy(true);
    setMessage(null);
    try {
      const reply = await createDay({ day: date, ...(copyFrom ? { copyFrom } : {}), blocksToo: copyFrom ? blocksToo : false });
      if (reply.ok) onCreated();
      else if (reply.reason === "exists") {
        setMessage(dayExists(dayLabel(date)));
        onCreated();
      } else setMessage("message" in reply ? reply.message : reply.reason === "forbidden" ? SCHEDULE_WORDS.cantChange : SCHEDULE_WORDS.gone);
    } catch {
      setMessage(SCHEDULE_WORDS.reload);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-line-subtle bg-raised p-4">
      <p>No VM time on {dayLabel(date)}.</p>
      {copying ? (
        <div className="flex flex-col gap-3">
          <label className="flex flex-col gap-1 text-sm">
            Times and people from
            <select value={from} onChange={(e) => setFrom(e.target.value)} className="min-h-11 rounded border border-line-strong bg-surface px-2">
              {sources.map((r) => (
                <option key={r.id} value={r.id}>
                  {dayLabel(r.day)}
                </option>
              ))}
            </select>
          </label>
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input type="checkbox" checked={blocksToo} onChange={(e) => setBlocksToo(e.target.checked)} className="size-5" />
            Blocks too
          </label>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" disabled={busy} onClick={() => setCopying(false)}>
              Cancel
            </Button>
            <Button onClick={() => create(from)} loading={busy} loadingText="Copying…" disabled={from === ""}>
              Copy day
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => create()} loading={busy} loadingText="Creating…">
            Start blank
          </Button>
          {sources.length > 0 ? (
            <Button variant="secondary" onClick={() => setCopying(true)}>
              Copy from…
            </Button>
          ) : null}
        </div>
      )}
      {message ? (
        <p role="alert" className="text-sm text-danger">
          {message}
        </p>
      ) : null}
    </div>
  );
}
