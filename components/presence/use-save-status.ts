// Saving the person's own status (0.7.2b spec 4.2.5, R3): the choice saves at once, the text on blur, Enter or after a
// short pause. The word beside the control says how it went; there is no toast. After a save the shared own status is
// set, which makes People republish. Outside the shell (no shared value) it keeps its own copy.

"use client";

import { useRef, useState } from "react";

import type { DraftStatus } from "@/components/planograms/use-planogram-draft";
import { setStatusAction } from "@/app/(app)/account/status-actions";
import { STATUS_TEXT_MAX } from "@/lib/presence/merge";
import type { OwnStatus } from "@/lib/presence/status";

import { useOwnStatus } from "./own-status";

export function useSaveStatus(initial: OwnStatus) {
  const shared = useOwnStatus();
  const [local, setLocal] = useState(initial);
  const value = shared?.own ?? local;
  const [status, setStatus] = useState<DraftStatus>({ kind: "idle" });
  // Only the newest save may report back: an older reply arriving late must not overwrite a newer result.
  const latest = useRef(0);

  async function save(next: OwnStatus): Promise<void> {
    const id = ++latest.current;
    if ((next.statusText ?? "").length > STATUS_TEXT_MAX) {
      setStatus({ kind: "refused", message: `Keep it to ${STATUS_TEXT_MAX} characters` });
      return;
    }
    setStatus({ kind: "saving" });
    try {
      const reply = await setStatusAction(next);
      if (id !== latest.current) return;
      if (reply.status !== "saved") {
        setStatus({ kind: "refused", message: "Couldn't save" });
        return;
      }
      if (shared) shared.setOwn(next, reply.statusAt);
      else setLocal(next);
      setStatus({ kind: "saved" });
    } catch {
      if (id === latest.current) setStatus({ kind: "refused", message: "Couldn't save. Check the connection and try again." });
    }
  }

  return { value, status, save };
}
