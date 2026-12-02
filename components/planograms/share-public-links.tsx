// Part 2 of the share sheet, publishers only (0.7.6 spec §4.1): make a public link (the secret shows once), list the
// active ones with Turn off, and the ended ones folded away. The list is fetched when the sheet opens.

"use client";

import { useCallback, useEffect, useState } from "react";

import { makeShareLinkAction, shareLinksAction, turnOffShareLinkAction } from "@/app/(app)/planograms/share-actions";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import type { ShareLinkView } from "@/lib/share/words";

import { ShareCopy } from "./share-copy";

const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });
const LENGTHS = [
  { value: "1", label: "1 day" },
  { value: "7", label: "7 days" },
  { value: "30", label: "30 days" },
] as const;
const OFFLINE = "Couldn't reach the server. Check the connection and try again.";

/** The full address of a public link: the share host when it is set, else the app's own address. */
export const publicLinkUrl = (token: string) => `${process.env.NEXT_PUBLIC_SHARE_ORIGIN || window.location.origin}/s/${token}`;

const opened = (n: number) => `opened ${n} ${n === 1 ? "time" : "times"}`;

function ActiveRow({ link, onChanged }: { link: ShareLinkView; onChanged: () => void }) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  async function turnOff() {
    setBusy(true);
    setMessage(null);
    try {
      const reply = await turnOffShareLinkAction(link.id);
      if ("message" in reply) setMessage(reply.message);
      else onChanged();
    } catch {
      setMessage(OFFLINE);
    } finally {
      setBusy(false);
    }
  }
  return (
    <li className="flex flex-col gap-2 py-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm text-ink">
          Made by {link.createdByName} · ends {day(link.expiresAt)} · {opened(link.openCount)}
        </span>
        {asking ? null : (
          <Button variant="quiet-danger" onClick={() => setAsking(true)}>
            Turn off
          </Button>
        )}
      </div>
      {asking ? (
        <div role="group" aria-label="Turn off this link" className="flex flex-col gap-2">
          <p className="text-sm text-ink">Turn off this link? Anyone using it will see that it ended.</p>
          <div className="flex gap-2">
            <Button variant="danger" onClick={turnOff} loading={busy} loadingText="Turning off…">
              Turn off
            </Button>
            <Button variant="secondary" onClick={() => setAsking(false)} disabled={busy}>
              Keep it
            </Button>
          </div>
        </div>
      ) : null}
      {message ? <p role="alert" className="text-sm text-danger">{message}</p> : null}
    </li>
  );
}

export function SharePublicLinks({ planogramId, fixtureName }: { planogramId: string; fixtureName: string }) {
  const [days, setDays] = useState<"1" | "7" | "30">("7");
  const [links, setLinks] = useState<ShareLinkView[] | null>(null);
  const [made, setMade] = useState<{ url: string; expiresAt: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const reply = await shareLinksAction(planogramId);
      if (reply.status === "ok") setLinks(reply.links);
      else setMessage(reply.message);
    } catch {
      setMessage(OFFLINE);
    }
  }, [planogramId]);
  useEffect(() => {
    // Scheduled, not synchronous in the effect (React Compiler rule); the list is read when the sheet opens.
    const t = setTimeout(load, 0);
    return () => clearTimeout(t);
  }, [load]);

  async function make() {
    setBusy(true);
    setMessage(null);
    try {
      const reply = await makeShareLinkAction(planogramId, Number(days));
      if (reply.status === "made") {
        setMade({ url: publicLinkUrl(reply.token), expiresAt: reply.expiresAt });
        await load();
      } else {
        setMessage(reply.message);
      }
    } catch {
      setMessage(OFFLINE);
    } finally {
      setBusy(false);
    }
  }

  const active = links?.filter((l) => l.active) ?? [];
  const ended = links?.filter((l) => !l.active) ?? [];

  return (
    <section aria-labelledby="share-public" className="flex flex-col gap-3 border-t border-line-subtle pt-4">
      <h3 id="share-public" className="font-medium text-ink">
        Public link
      </h3>
      <p className="text-sm text-ink-muted">For someone without an account. It shows the published planogram.</p>
      <div className="flex flex-col gap-2">
        <SegmentedControl label="Link ends in" options={LENGTHS} value={days} onChange={setDays} />
        <div>
          <Button onClick={make} loading={busy} loadingText="Making…">
            Make a public link
          </Button>
        </div>
      </div>
      {message ? <p role="alert" className="text-sm text-danger">{message}</p> : null}
      {made ? (
        <div data-new-link className="flex flex-col gap-2 rounded border border-line bg-surface p-3">
          <p className="text-sm text-ink">Anyone with this link can see the published planogram until {day(made.expiresAt)}. No sign-in needed.</p>
          <p className="text-sm text-ink-muted">This link shows once. Copy it now.</p>
          <ShareCopy url={made.url} title={`${fixtureName} public link`} />
        </div>
      ) : null}
      {active.length > 0 ? (
        <ul aria-label="Public links" className="flex flex-col divide-y divide-line-subtle">
          {active.map((l) => (
            <ActiveRow key={l.id} link={l} onChanged={load} />
          ))}
        </ul>
      ) : null}
      {ended.length > 0 ? (
        <details className="text-sm">
          <summary className="min-h-11 cursor-pointer content-center text-ink">Ended links ({ended.length})</summary>
          <ul className="flex flex-col divide-y divide-line-subtle">
            {ended.map((l) => (
              <li key={l.id} className="py-2 text-ink-muted">
                {l.turnedOffAt ? `Turned off by ${l.turnedOffByName ?? "someone"}` : `Ended ${day(l.expiresAt)}`} · made by {l.createdByName} · {opened(l.openCount)}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </section>
  );
}
