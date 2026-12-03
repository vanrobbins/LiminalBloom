// Copy and Share for one address, used by both parts of the share sheet. "Link copied" shows beside the buttons
// (a quick action whose result is on screen: no toast, CODESTYLE rule 13) and is announced politely.

"use client";

import { Copy, Share } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";

export function ShareCopy({ url, title }: { url: string; title: string }) {
  const [note, setNote] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function";

  function say(text: string) {
    setNote(text);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setNote(null), 3000);
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      say("Link copied");
    } catch {
      say("Couldn't copy. Select the link and copy it.");
    }
  }
  async function share() {
    try {
      await navigator.share({ title, url });
    } catch {
      // Closing the phone's own sheet rejects; nothing to say.
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <input readOnly value={url} aria-label={`${title} address`} onFocus={(e) => e.currentTarget.select()} className="min-h-11 w-full rounded border border-line-strong bg-surface px-3 text-base text-ink" />
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="secondary" onClick={copy}>
          <Copy aria-hidden="true" strokeWidth={1.75} className="size-5" />
          Copy link
        </Button>
        {canShare ? (
          <Button variant="secondary" onClick={share}>
            <Share aria-hidden="true" strokeWidth={1.75} className="size-5" />
            Share
          </Button>
        ) : null}
        <span role="status" className="text-sm text-ink-muted">
          {note}
        </span>
      </div>
    </div>
  );
}
