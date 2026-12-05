"use client";

// The editor's state for one day (spec §5.2): ops -> validate (inside the op) -> history -> save queue. The app passes
// `save`, its server action; the hook sends one request at a time, 600 ms after the last edit, retries with backoff,
// flushes on unmount and pagehide, and on a conflict takes the server's day and says how many changes were dropped.

import { useCallback, useEffect, useRef, useState } from "react";

import type { DayChanges } from "../diff";
import { canRedo, canUndo, EMPTY_HISTORY, record, redo, undo, type History } from "../history";
import type { Day, ScheduleTaskSource } from "../model";
import type { Result } from "../ops";
import { begin, conflictNotice, conflicted, createQueue, failed, hasPending, SAVE_DELAY_MS, succeeded, type Queue } from "../save-queue";
import type { SaveStatus } from "./save-state";

export type SaveResult = { ok: true; version: number } | { ok: false; reason: "conflict"; day: Day } | { ok: false; reason: string };
export type SaveDay = (changes: DayChanges, expectedVersion: number) => Promise<SaveResult>;
export type DayEditorOptions = { save: SaveDay; taskSource?: ScheduleTaskSource };

type State = { day: Day; history: History; queue: Queue; notice: string | null };

const typing = (el: EventTarget | null) =>
  el instanceof HTMLElement && (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName));

export function useDayEditor(initial: Day, { save, taskSource }: DayEditorOptions) {
  const [state, setState] = useState<State>(() => ({ day: initial, history: EMPTY_HISTORY, queue: createQueue(initial), notice: null }));
  const ref = useRef(state);
  const saveRef = useRef(save);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const commit = useCallback((next: State) => {
    ref.current = next;
    setState(next);
  }, []);
  useEffect(() => {
    saveRef.current = save;
  }, [save]);

  const clear = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };

  const pump = useCallback(
    async function run(): Promise<void> {
      clear();
      const cur = ref.current;
      const started = begin(cur.queue, cur.day);
      if (!started) return;
      commit({ ...cur, queue: started.queue });
      let result: SaveResult;
      try {
        result = await saveRef.current(started.request, cur.queue.confirmed.version);
      } catch {
        result = { ok: false, reason: "error" };
      }
      const now = ref.current;
      if (result.ok) {
        const queue = succeeded(now.queue, result.version);
        const next = { ...now, queue, day: { ...now.day, version: result.version } };
        commit(next);
        if (hasPending(queue, next.day)) timer.current = setTimeout(run, SAVE_DELAY_MS);
      } else if (result.reason === "conflict" && "day" in result) {
        const lost = conflicted(now.queue, now.day, result.day);
        commit({ day: result.day, history: EMPTY_HISTORY, queue: lost.queue, notice: conflictNotice(lost.dropped) });
      } else {
        const retry = failed(now.queue);
        commit({ ...now, queue: retry.queue });
        timer.current = setTimeout(run, retry.retryInMs);
      }
    },
    [commit],
  );

  const schedule = useCallback(() => {
    clear();
    timer.current = setTimeout(() => void pump(), SAVE_DELAY_MS);
  }, [pump]);

  /** Run an op on the day. A refusal leaves the day alone and returns its words. */
  const edit = useCallback(
    (op: (day: Day) => Result): Result => {
      const cur = ref.current;
      const result = op(cur.day);
      if (!result.ok) return result;
      commit({ ...cur, day: result.day, history: record(cur.history, cur.day, result.day), notice: null });
      schedule();
      return result;
    },
    [commit, schedule],
  );

  const setPriorities = useCallback((text: string) => edit((day) => ({ ok: true, day: { ...day, priorities: text.trim() === "" ? null : text } })), [edit]);

  const step = useCallback(
    (kind: typeof undo) => {
      const cur = ref.current;
      const stepped = kind(cur.history, cur.day);
      if (!stepped) return null;
      commit({ ...cur, day: stepped.day, history: stepped.history });
      schedule();
      return stepped.skipped ? ("skipped" as const) : ("done" as const);
    },
    [commit, schedule],
  );
  const undoEdit = useCallback(() => step(undo), [step]);
  const redoEdit = useCallback(() => step(redo), [step]);

  useEffect(() => {
    const flush = () => void pump();
    window.addEventListener("pagehide", flush);
    return () => {
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, [pump]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== "z" || typing(e.target)) return;
      e.preventDefault();
      if (e.shiftKey) redoEdit();
      else undoEdit();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [undoEdit, redoEdit]);

  const unsafe = state.queue.inFlight !== null || state.queue.attempt > 0;
  useEffect(() => {
    if (!unsafe) return;
    const onLeave = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", onLeave);
    return () => window.removeEventListener("beforeunload", onLeave);
  }, [unsafe]);

  const status: SaveStatus = state.queue.attempt > 0 ? "retrying" : hasPending(state.queue, state.day) ? "saving" : "saved";

  return {
    day: state.day,
    status,
    notice: state.notice,
    dismissNotice: useCallback(() => commit({ ...ref.current, notice: null }), [commit]),
    edit,
    setPriorities,
    undo: undoEdit,
    redo: redoEdit,
    canUndo: canUndo(state.history),
    canRedo: canRedo(state.history),
    flush: pump,
    taskSource,
  };
}
