"use client";

// The save state in words (spec §2): "Saved" / "Saving…" / "Not saved, trying again". A polite live region, so the
// change is announced without moving focus; the conflict line is its own role="status" next to it.

export type SaveStatus = "saved" | "saving" | "retrying";

const WORDS: Record<SaveStatus, string> = { saved: "Saved", saving: "Saving…", retrying: "Not saved, trying again" };

export function SaveState({ status, notice, onDismissNotice }: { status: SaveStatus; notice?: string | null; onDismissNotice?: () => void }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
      {notice ? null : (
        <span role="status" className={status === "retrying" ? "text-danger" : "text-ink-muted"}>
          {WORDS[status]}
        </span>
      )}
      {notice ? (
        <span role="status" className="text-sm leading-normal text-ink">
          {notice}
          {onDismissNotice ? (
            <button type="button" onClick={onDismissNotice} className="ml-2 inline-flex min-h-11 items-center underline underline-offset-4">
              Dismiss
            </button>
          ) : null}
        </span>
      ) : null}
    </div>
  );
}
