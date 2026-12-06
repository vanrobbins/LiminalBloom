// The product import, one step at a time: file, columns, check and import, result (0.8.6 spec §4.1).
// The file is read in this browser and never stored; the server is sent the Ready rows as mapped cell text and
// checks them again. The two pages pass their own actions, so one component serves a store and a company.

"use client";

import { FileUp } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type { importProductsAction, importSetupAction } from "@/app/(app)/products/import/actions";
import { Button } from "@/components/ui/button";
import { checkRows, type SkippedRow } from "@/lib/import/check";
import { NO_MAPPING, type ImportMapping } from "@/lib/import/fields";
import { guessColumns } from "@/lib/import/guess";
import { MAX_IMPORT_BYTES, MAX_IMPORT_ROWS } from "@/lib/import/limits";
import { cellsFromTable } from "@/lib/import/payload";
import { IMPORT_SHEET_TEXT, IMPORT_TEXT, importButton, importingText, readingText } from "@/lib/import/text";
import type { SheetTable } from "@/lib/sheet/csv";
import { readSheetFile } from "@/lib/sheet/read";

import { COLUMNS_PROBLEM_ID, columnsProblem, ImportColumns } from "./import-columns";
import { ImportPreview } from "./import-preview";
import { ImportResult } from "./import-result";

type Setup = Extract<Awaited<ReturnType<typeof importSetupAction>>, { status: "ok" }>;
type Step = 0 | 1 | 2 | 3;

type ImportStepsProps = {
  kind: "store" | "company";
  setupAction: typeof importSetupAction;
  importAction: typeof importProductsAction;
};

const BLOCKED = { forbidden: "Your role can't import products.", "set-by-company": "This store's products are set by its company." } as const;

export function ImportSteps({ kind, setupAction, importAction }: ImportStepsProps) {
  const [setup, setSetup] = useState<Setup | null>(null);
  const [loadError, setLoadError] = useState("");
  const [step, setStep] = useState<Step>(0);
  const [fileName, setFileName] = useState("");
  const [reading, setReading] = useState("");
  const [table, setTable] = useState<SheetTable | null>(null);
  const [mapping, setMapping] = useState<ImportMapping>(NO_MAPPING);
  const [everyRowId, setEveryRowId] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [isBusy, setIsBusy] = useState(false);
  const [done, setDone] = useState<{ imported: number; serverSkipped: SkippedRow[] } | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const stepLine = useRef<HTMLHeadingElement>(null);
  const pendingFocus = useRef(false);

  // The catalog's current names and keys; fetched on open and again for "Import another file".
  const loadSetup = useCallback(
    () =>
      setupAction()
        .then((s) => {
          if (s.status === "ok") setSetup(s);
          else setLoadError(BLOCKED[s.status]);
        })
        .catch(() => setLoadError("Couldn't open the import. Check your connection and try again.")),
    [setupAction],
  );

  useEffect(() => {
    void loadSetup();
  }, [loadSetup]);

  // A step change moves focus to the step line, so a screen reader hears it and the keyboard keeps its place.
  // The line is unmounted while "Import another file" reloads the catalog, so the request waits until it is back.
  useEffect(() => {
    if (pendingFocus.current && stepLine.current) {
      pendingFocus.current = false;
      stepLine.current.focus();
    }
  }, [step, setup]);

  const everyRowName = everyRowId === null ? null : (setup?.categories.find((c) => c.id === everyRowId)?.name ?? null);
  const cells = useMemo(() => (table ? cellsFromTable(table, mapping, everyRowName) : []), [table, mapping, everyRowName]);
  const result = useMemo(() => (step >= 2 && setup ? checkRows(cells, setup.categories, setup.existing) : null), [step, cells, setup]);

  if (loadError) return <p role="alert" className="text-danger">{loadError}</p>;
  if (!setup) return <p className="text-ink-muted">Loading…</p>;
  const ready = setup;

  const go = (to: Step) => {
    setMessage("");
    pendingFocus.current = true;
    setStep(to);
  };

  async function chooseFile(file: File | undefined) {
    if (!file) return;
    setMessage("");
    setReading(file.name);
    const read = await readSheetFile(file, { maxBytes: MAX_IMPORT_BYTES, maxRows: MAX_IMPORT_ROWS, text: IMPORT_SHEET_TEXT });
    setReading("");
    if (input.current) input.current.value = "";
    if (!read.ok) return setMessage(read.message);
    const guessed = guessColumns(read.table, ready.categories);
    setFileName(file.name);
    setTable(read.table);
    setMapping(guessed);
    setEveryRowId(null);
    go(1);
  }

  async function submit() {
    if (!result) return;
    const readyRows = new Set(result.ready.map((r) => r.row));
    setIsBusy(true);
    setMessage("");
    try {
      const reply = await importAction(cells.filter((c) => readyRows.has(c.row)));
      if (reply.status === "saved") {
        setDone({ imported: reply.imported, serverSkipped: reply.skipped });
        return go(3);
      }
      setMessage(reply.status === "invalid" ? reply.message : BLOCKED[reply.status]);
    } catch {
      setMessage("Couldn't import. Check your connection and try again.");
    } finally {
      setIsBusy(false);
    }
  }

  function startOver() {
    setTable(null);
    setFileName("");
    setDone(null);
    setMapping(NO_MAPPING);
    setEveryRowId(null);
    setSetup(null);
    void loadSetup();
    go(0);
  }

  return (
    <div className="flex flex-col gap-5">
      <h2 ref={stepLine} tabIndex={-1} className="text-sm font-normal text-ink-muted outline-none">
        Step {step + 1} of {IMPORT_TEXT.steps.length + 1}: {step === 3 ? "Done" : IMPORT_TEXT.steps[step]}
      </h2>
      {step === 0 ? (
        <div className="flex flex-col gap-2">
          <button
            type="button"
            onClick={() => input.current?.click()}
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => {
              event.preventDefault();
              void chooseFile(event.dataTransfer.files[0]);
            }}
            className="flex min-h-32 w-full flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-line-strong bg-raised px-4 py-6 text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
          >
            <FileUp aria-hidden="true" strokeWidth={1.75} className="size-6" />
            <span>Choose a .csv or .xlsx file</span>
            <span className="text-sm text-ink-muted">or drop it here</span>
          </button>
          <input ref={input} type="file" accept=".csv,.xlsx" tabIndex={-1} className="sr-only" aria-label="Product spreadsheet" onChange={(event) => void chooseFile(event.target.files?.[0])} />
          <p className="text-sm text-ink-muted">Up to 2 MB and 2,000 rows. It is read on this device and not kept. Keep style numbers with leading zeros as text cells in the sheet.</p>
          <p role="status" className={reading ? "text-sm text-ink" : "sr-only"}>
            {reading ? readingText(reading) : ""}
          </p>
        </div>
      ) : null}
      {step === 1 && table ? (
        <>
          <p className="text-sm text-ink-muted">{fileName}</p>
          <ImportColumns
            table={table}
            mapping={mapping}
            categories={ready.categories}
            everyRowId={everyRowId}
            onChange={(m, every) => {
              setMapping(m);
              setEveryRowId(every);
            }}
          />
        </>
      ) : null}
      {step === 2 && result ? <ImportPreview result={result} categories={ready.categories} /> : null}
      {step === 3 && done && result ? <ImportResult imported={done.imported} notImported={[...result.skipped, ...done.serverSkipped]} kind={kind} onAnother={startOver} /> : null}
      {message ? (
        <p role="alert" className="text-danger">
          {message}
        </p>
      ) : null}
      {step !== 3 ? (
        <div className="flex flex-wrap items-center gap-3">
          {step > 0 ? (
            <Button variant="secondary" onClick={() => go((step - 1) as Step)} disabled={isBusy}>
              Back
            </Button>
          ) : null}
          {step === 1 ? (
            <Button onClick={() => go(2)} disabled={columnsProblem(mapping, everyRowId) !== null} aria-describedby={columnsProblem(mapping, everyRowId) !== null ? COLUMNS_PROBLEM_ID : undefined}>
              Next
            </Button>
          ) : null}
          {step === 2 ? (
            <Button onClick={() => void submit()} disabled={!result || result.ready.length === 0} loading={isBusy} loadingText={importingText(result?.ready.length ?? 0)}>
              {importButton(result?.ready.length ?? 0)}
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
