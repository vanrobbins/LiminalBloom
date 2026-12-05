// The import screen: pick a schedule (or a new one), pick Electron JSON files, check each file's day, then Import.
// The preview reads the files in the browser; the server reads them again and decides.

"use client";

import Link from "next/link";
import { useMemo, useState } from "react";

import { addDays, isDate } from "@liminal-bloom/scheduler/time";
import { Button } from "@liminal-bloom/ui/button";

import { importSchedules, type FileResult, type ImportResult } from "@/app/import/actions";
import { browserTimeZone } from "@/components/plan-fields";
import { ImportPreview, type PreviewRow } from "@/components/import-preview";
import { planColours, wantedColours } from "@/lib/import/colours";
import { MAX_FILE_BYTES, MAX_FILES, MAX_TOTAL_BYTES, parseElectron, type ElectronFile } from "@/lib/import/electron";
import { fold } from "@/lib/import/fold";

type Picked = { name: string; text: string; file: ElectronFile | null; error: string | null };
const INPUT = "min-h-11 rounded border border-line-strong bg-raised px-3 text-base text-ink";

async function pick(list: FileList): Promise<{ picked: Picked[]; error: string | null }> {
  const files = [...list].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  if (files.length > MAX_FILES) return { picked: [], error: `Pick up to ${MAX_FILES} files at a time.` };
  if (files.reduce((n, f) => n + f.size, 0) > MAX_TOTAL_BYTES) return { picked: [], error: "Those files are over 2 MB together. Pick fewer." };
  const picked = await Promise.all(
    files.map(async (f): Promise<Picked> => {
      if (f.size > MAX_FILE_BYTES) return { name: f.name, text: "", file: null, error: "This file is over 256 KB." };
      const text = await f.text();
      const parsed = parseElectron(text);
      return { name: f.name, text, file: parsed.ok ? parsed.file : null, error: parsed.ok ? null : parsed.error };
    }),
  );
  return { picked, error: null };
}

export function ImportScreen({ plans }: { plans: { id: string; name: string }[] }) {
  const [planId, setPlanId] = useState(plans[0]?.id ?? "new");
  const [name, setName] = useState("Imported schedule");
  const [picked, setPicked] = useState<Picked[]>([]);
  const [start, setStart] = useState("");
  const [edited, setEdited] = useState<Record<number, string>>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ImportResult | null>(null);

  const dates = useMemo(() => {
    let blank = 0;
    return picked.map((p, i) => {
      const fallback = isDate(start) ? addDays(start, blank) : "";
      if (!p.file?.week) blank++;
      return edited[i] ?? p.file?.week ?? fallback;
    });
  }, [picked, start, edited]);
  const rows = useMemo<PreviewRow[]>(() => {
    const { ids } = planColours([], wantedColours(picked.flatMap((p) => (p.file ? [p.file] : []))));
    return picked.map((p) => ({ name: p.name, week: p.file?.week ?? null, folded: p.file ? fold(p.file, ids) : { ok: false, error: p.error ?? "" } }));
  }, [picked]);
  const ready = rows.some((r, i) => r.folded.ok && isDate(dates[i])) && (planId !== "new" || name.trim() !== "");

  async function choose(list: FileList | null) {
    if (!list || list.length === 0) return;
    const next = await pick(list);
    setProblem(next.error);
    setPicked(next.picked);
    setEdited({});
    setResult(null);
    if (!start) setStart(new Date().toLocaleDateString("en-CA"));
  }

  async function submit() {
    setBusy(true);
    try {
      const files = picked.flatMap((p, i) => (rows[i].folded.ok ? [{ name: p.name, text: p.text, date: dates[i] }] : []));
      setResult(await importSchedules({ planId, name, timeZone: browserTimeZone(), files }));
    } catch {
      setResult({ ok: false, error: "Couldn't import. Check your connection and try again." });
    } finally {
      setBusy(false);
    }
  }

  const needStart = picked.some((p) => p.file && !p.file.week);
  return (
    <div className="flex flex-col gap-5">
      <label className="flex flex-col gap-1 text-sm text-ink">
        Import into
        <select className={INPUT} value={planId} onChange={(event) => setPlanId(event.target.value)}>
          {plans.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          <option value="new">New schedule</option>
        </select>
      </label>
      {planId === "new" ? (
        <label className="flex flex-col gap-1 text-sm text-ink">
          Name
          <input className={INPUT} value={name} maxLength={60} onChange={(event) => setName(event.target.value)} />
        </label>
      ) : null}
      <label className="flex flex-col gap-1 text-sm text-ink">
        Schedule files (.json)
        <input type="file" accept=".json,application/json" multiple className="min-h-11 text-base text-ink" onChange={(event) => void choose(event.target.files)} />
        <span className="text-ink-muted">Up to 40 files, 256 KB each. One file is one day.</span>
      </label>
      {problem ? <p role="alert" className="text-sm text-danger">{problem}</p> : null}
      {needStart ? (
        <label className="flex flex-col gap-1 text-sm text-ink">
          Start date for files without a day
          <input type="date" className={INPUT} value={start} onChange={(event) => setStart(event.target.value)} />
        </label>
      ) : null}
      {rows.length > 0 ? (
        <ul aria-label="Files" className="flex flex-col gap-2">
          {rows.map((row, i) => <ImportPreview key={`${i}-${row.name}`} row={row} date={dates[i]} onDate={(value) => setEdited((e) => ({ ...e, [i]: value }))} clash={dates[i] !== "" && dates.indexOf(dates[i]) !== i} />)}
        </ul>
      ) : null}
      <div><Button onClick={() => void submit()} loading={busy} loadingText="Importing…" disabled={!ready}>Import</Button></div>
      {result ? <Outcome result={result} /> : null}
    </div>
  );
}

function Outcome({ result }: { result: ImportResult }) {
  if (!result.ok) return <p role="alert" className="text-sm text-danger">{result.error}</p>;
  const mark: Record<FileResult["status"], string> = { imported: "Imported", skipped: "Skipped", failed: "Not imported" };
  return (
    <section aria-label="Import result" role="status" className="flex flex-col gap-2">
      <ul className="flex flex-col gap-1 text-sm text-ink">
        {result.results.map((r, i) => <li key={i}><span className="font-medium">{mark[r.status]}:</span> {r.name}. {r.message}</li>)}
      </ul>
      {result.planId !== "" && <Link href={`/s/${result.planId}`} className="inline-flex min-h-11 items-center text-sm text-ink underline underline-offset-4">Open the schedule</Link>}
    </section>
  );
}
