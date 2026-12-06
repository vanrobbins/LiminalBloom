// "Download my data" on /account and /agree (0.8.10.5): the password, then the file is saved by the browser as
// liminal-bloom-<date>.json from a Blob link (a download needs no extra CSP source).

"use client";

import { Download } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { CONNECTION_ERROR } from "@/lib/connection-error";

export type DownloadAction = (password: string) => Promise<{ status: "ok"; filename: string; json: string } | { status: "refused"; message: string }>;

/** `bare` is for a place that is already a card. */
export function DownloadDataCard({ action, bare = false }: { action: DownloadAction; bare?: boolean }) {
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);

  async function download(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setMessage(null);
    setSaved(null);
    try {
      const reply = await action(password);
      if (reply.status === "refused") return setMessage(reply.message);
      const url = URL.createObjectURL(new Blob([reply.json], { type: "application/json" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = reply.filename;
      document.body.append(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      setPassword("");
      setSaved(reply.filename);
    } catch {
      setMessage(CONNECTION_ERROR);
    } finally {
      setBusy(false);
    }
  }

  const Frame = bare ? "div" : Card;
  return (
    <Frame {...(bare ? { className: "flex flex-col gap-3" } : { compact: true })} role="region" aria-labelledby="download-data-heading">
      <h2 id="download-data-heading" className={`${bare ? "" : "mb-3 "}text-lg font-semibold text-ink`}>
        Download my data
      </h2>
      <form onSubmit={download} className="flex flex-col gap-3">
        <p className="text-sm text-ink-muted">A file with your account, sign-in methods, sessions, stores, schedules, help requests and tasks. No passwords or keys. Up to 3 a day.</p>
        <Input type="password" label="Your password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
        {message ? (
          <p role="alert" className="text-sm text-danger">
            {message}
          </p>
        ) : null}
        {saved ? (
          <p role="status" className="text-sm text-ink">
            Saved as {saved}.
          </p>
        ) : null}
        <Button type="submit" variant="secondary" className="self-start" loading={busy} loadingText="Preparing…" disabled={password === ""}>
          <Download aria-hidden="true" strokeWidth={1.75} className="size-4" />
          Download my data
        </Button>
      </form>
    </Frame>
  );
}
