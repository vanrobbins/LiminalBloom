// The weekly stock log upload, one step at a time: week, file, columns, preview, Submit (0.7.4 spec §4.1, §5.1b).
// The file is read in this browser (readStockFile loads read-excel-file only for .xlsx) and never stored; the server
// is sent the matched rows and checks them again. Mounted only while the sheet is open, so each opening starts fresh.

"use client";

import { Label } from "radix-ui";
import { useEffect, useRef, useState } from "react";

import { currentLogForAction, stockLogSetupAction, submitStockLogAction, type SubmitReply } from "@/app/(app)/products/stock-log/actions";
import { Button } from "@/components/ui/button";
import { FIELD_CLASSES } from "@/components/ui/password-field";
import { guessColumns, mappingToSaved, validateMapping, type ColumnMapping } from "@/lib/stock/columns";
import type { StockTable } from "@/lib/stock/csv";
import { matchRows } from "@/lib/stock/match";
import { replacesText } from "@/lib/stock/text";
import { weekChoices, weekLabel } from "@/lib/stock/week";
import { readStockFile } from "@/lib/stock/xlsx";

import { ColumnPicker } from "./column-picker";
import { LogPreview } from "./log-preview";

type Setup = NonNullable<Awaited<ReturnType<typeof stockLogSetupAction>>>;
type Step = "week" | "file" | "columns" | "preview";
const STEPS: Step[] = ["week", "file", "columns", "preview"];
const TITLES: Record<Step, string> = { week: "Which week", file: "The file", columns: "Columns", preview: "Check and send" };

export type SavedLog = Extract<SubmitReply, { status: "saved" }> & { week: string };

type UploadStepsProps = { showTable: boolean; onSaved: (saved: SavedLog) => void };

export function UploadSteps({ showTable, onSaved }: UploadStepsProps) {
  const [setup, setSetup] = useState<Setup | null | "failed">(null);
  const [step, setStep] = useState<Step>("week");
  const [week, setWeek] = useState("");
  const [fileName, setFileName] = useState("");
  const [table, setTable] = useState<StockTable | null>(null);
  const [mapping, setMapping] = useState<ColumnMapping>({ product: null, onHand: null, sold: null });
  const [replaces, setReplaces] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [isBusy, setIsBusy] = useState(false);
  const stepLine = useRef<HTMLHeadingElement>(null);
  const firstStep = useRef(true);

  // A step change moves focus to the step line, so a screen reader hears it and the keyboard keeps its place.
  useEffect(() => {
    if (firstStep.current) firstStep.current = false;
    else stepLine.current?.focus();
  }, [step]);

  useEffect(() => {
    let live = true;
    stockLogSetupAction()
      .then((s) => {
        if (!live) return;
        setSetup(s ?? "failed");
        if (s) setWeek(s.thisWeek.week);
      })
      .catch(() => live && setSetup("failed"));
    return () => {
      live = false;
    };
  }, []);

  if (setup === null) return <p className="text-ink-muted">Loading…</p>;
  if (setup === "failed") return <p role="alert" className="text-danger">Couldn&apos;t open the upload. Check your connection and try again.</p>;
  const ready = setup;

  const at = STEPS.indexOf(step);
  const go = (to: Step) => {
    setMessage("");
    setStep(to);
  };

  async function chooseFile(file: File | undefined) {
    if (!file) return;
    setIsBusy(true);
    setMessage("");
    const read = await readStockFile(file);
    setIsBusy(false);
    if (!read.ok) return setMessage(read.message);
    setFileName(file.name);
    setTable(read.table);
    setMapping(guessColumns(read.table, ready.mapping));
    go("columns");
  }

  async function toPreview() {
    setIsBusy(true);
    try {
      const current = await currentLogForAction(week);
      setReplaces(current ? replacesText(current.by, current.at, ready.zone) : null);
      go("preview");
    } catch {
      setMessage("Couldn't check the week. Check your connection and try again.");
    } finally {
      setIsBusy(false);
    }
  }

  const match = step === "preview" && table ? matchRows(table, mapping, ready.catalog) : null;

  async function submit() {
    if (!match || !table) return;
    setIsBusy(true);
    setMessage("");
    try {
      const reply = await submitStockLogAction({
        week,
        fileName,
        columns: mappingToSaved(table, mapping),
        skipped: match.skipped.length,
        lines: match.lines.map(({ productId, sizeId, onHand, sold }) => ({ productId, sizeId, onHand, sold })),
      });
      if (reply.status === "saved") return onSaved({ ...reply, week });
      setMessage(reply.status === "invalid" ? reply.message : "Your role can't send the weekly stock log.");
    } catch {
      setMessage("Couldn't send the log. Check your connection and try again.");
    } finally {
      setIsBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <h3 ref={stepLine} tabIndex={-1} className="text-sm font-normal text-ink-muted outline-none">
        Step {at + 1} of {STEPS.length}: {TITLES[step]}
      </h3>
      {step === "week" ? (
        <div className="flex flex-col gap-1">
          <Label.Root htmlFor="stock-week" className="text-sm text-ink">
            Week
          </Label.Root>
          <select id="stock-week" value={week} onChange={(event) => setWeek(event.target.value)} className={FIELD_CLASSES}>
            {[...new Set([ready.thisWeek.current, ...weekChoices(ready.zone)])].map((w) => (
              <option key={w} value={w}>
                {weekLabel(w)}
                {w === ready.thisWeek.week ? " (last full week)" : w === ready.thisWeek.current ? " (this week)" : ""}
              </option>
            ))}
          </select>
        </div>
      ) : null}
      {step === "file" ? (
        <div className="flex flex-col gap-2">
          <label className="inline-flex min-h-11 cursor-pointer items-center justify-center self-start rounded border border-line-strong bg-raised px-4 text-ink focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ink">
            <span>{isBusy ? "Reading…" : "Choose a .csv or .xlsx file"}</span>
            <input type="file" accept=".csv,.xlsx" className="sr-only" aria-label="Weekly stock log file" onChange={(event) => void chooseFile(event.target.files?.[0])} />
          </label>
          <p className="text-sm text-ink-muted">Up to 2 MB. It is read on this device and not kept.</p>
        </div>
      ) : null}
      {step === "columns" && table ? <ColumnPicker table={table} mapping={mapping} onChange={setMapping} /> : null}
      {match ? <LogPreview match={match} catalog={ready.catalog} replaces={replaces} showTable={showTable} /> : null}
      {message ? (
        <p role="alert" className="text-danger">
          {message}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        {at > 0 ? (
          <Button variant="secondary" onClick={() => go(STEPS[at - 1])} disabled={isBusy}>
            Back
          </Button>
        ) : null}
        {step === "week" ? <Button onClick={() => go("file")}>Next</Button> : null}
        {step === "columns" ? (
          <Button onClick={() => void toPreview()} disabled={validateMapping(mapping) !== null} loading={isBusy} loadingText="Checking…">
            Next
          </Button>
        ) : null}
        {step === "preview" ? (
          <Button onClick={() => void submit()} disabled={!match || match.lines.length === 0} loading={isBusy} loadingText="Sending…">
            Submit
          </Button>
        ) : null}
      </div>
    </div>
  );
}
