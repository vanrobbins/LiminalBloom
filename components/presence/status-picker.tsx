// Own status: Online, Away or Do not disturb and a short text (0.7.2b spec 4.2.5). Shown in the phone's account
// sheet and on the Account page. The choice saves at once; the text on blur, Enter or after a pause (R3). How it
// went is said beside the control, in place, never as a toast.

"use client";

import { Check } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";

import { PanelSaveLine } from "@/components/planograms/panel-save-line";
import { STATUS_TEXT_MAX, type PresenceStatus } from "@/lib/presence/merge";
import type { OwnStatus } from "@/lib/presence/status";

import { useOwnStatus } from "./own-status";
import { PresenceDot } from "./presence-dot";
import { useSaveStatus } from "./use-save-status";

export const STATUS_WORDS: Record<PresenceStatus, string> = { online: "Online", away: "Away", dnd: "Do not disturb" };
const CHOICES: PresenceStatus[] = ["online", "away", "dnd"];
const PAUSE_MS = 800;

export function StatusPicker({ initial }: { initial: OwnStatus }) {
  const { value, status, save } = useSaveStatus(initial);
  const [draft, setDraft] = useState(value.statusText ?? "");
  const labelId = useId();
  const inputId = useId();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // What the next save is built from, kept current so a timer set a moment ago never saves old words.
  const live = useRef({ value, draft });
  useEffect(() => {
    live.current = { value, draft };
  });
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);

  function saveText() {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const text = live.current.draft.trim();
    if (text === (live.current.value.statusText ?? "")) return;
    void save({ status: live.current.value.status, statusText: text === "" ? null : text });
  }

  return (
    <div role="group" aria-labelledby={labelId} data-status-picker className="flex flex-col gap-2">
      <p id={labelId} className="text-sm font-medium text-ink">
        Status
      </p>
      <div className="flex flex-wrap gap-2">
        {CHOICES.map((choice) => (
          <button
            key={choice}
            type="button"
            aria-pressed={value.status === choice}
            onClick={() => {
              if (timer.current) clearTimeout(timer.current);
              timer.current = null;
              void save({ status: choice, statusText: draft.trim() === "" ? null : draft.trim() });
            }}
            className="group inline-flex min-h-11 items-center gap-2 rounded border border-line-strong bg-raised px-3 text-sm text-ink aria-pressed:border-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
          >
            <PresenceDot status={choice} />
            {/* The dot's words are for a screen reader; the button shows them too. */}
            <span aria-hidden="true">{STATUS_WORDS[choice]}</span>
            <Check aria-hidden="true" strokeWidth={1.75} className="invisible size-4 group-aria-pressed:visible" />
          </button>
        ))}
      </div>
      <label htmlFor={inputId} className="sr-only">
        Status text
      </label>
      <div className="flex items-center gap-2">
        <input
          id={inputId}
          type="text"
          value={draft}
          maxLength={STATUS_TEXT_MAX}
          placeholder="Add a short note"
          onChange={(event) => {
            setDraft(event.target.value);
            if (timer.current) clearTimeout(timer.current);
            timer.current = setTimeout(saveText, PAUSE_MS);
          }}
          onBlur={saveText}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              saveText();
            }
          }}
          className="min-h-11 min-w-0 flex-1 rounded border border-line-strong bg-raised px-3 text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
        />
        <span aria-hidden="true" className="shrink-0 text-sm text-ink-muted">
          {draft.length}/{STATUS_TEXT_MAX}
        </span>
      </div>
      {status.kind === "refused" ? (
        <p role="status" aria-live="polite" className="min-h-6 text-sm text-danger">
          {status.message}
        </p>
      ) : (
        <PanelSaveLine status={status} />
      )}
    </div>
  );
}

/** The picker for the phone's account sheet: only inside the signed-in shell, where the shared status lives. */
export function ShellStatusPicker() {
  const shared = useOwnStatus();
  return shared ? <StatusPicker initial={shared.own} /> : null;
}
