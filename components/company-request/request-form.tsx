// The request form (spec 0.7.1 5.1): one field, the company name (2 to 60), and Send request. A person already
// in a company is asked first, in the hand-off's words: the new company moves them out of the old one. A refusal
// shows under the field; a lost connection is the one toast. On success the page refreshes into the waiting card.

"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { sendCompanyRequestAction, sendUpgradeRequestAction } from "@/app/(app)/request-company/actions";
import { useHelpCall } from "@/components/help/use-help-call";
import { Button } from "@/components/ui/button";
import { Dialog, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { cleanCompanyName, MAX_COMPANY_NAME, SEND_REFUSAL_TEXT } from "@/lib/companies/request-rules";
import { upgradeBlockText } from "@/lib/companies/request-upgrade-text";

/** `upgrade` turns the form into "make this store a company" (0.8.10): the name starts as the store's and the request names the store. */
export function RequestForm({ currentCompany, upgrade }: { currentCompany: string | null; upgrade?: { storeId: string; storeName: string } }) {
  const router = useRouter();
  const { isBusy, call } = useHelpCall();
  const [name, setName] = useState(upgrade?.storeName.slice(0, MAX_COMPANY_NAME) ?? "");
  const [problem, setProblem] = useState<string | null>(null);
  const [isAsking, setIsAsking] = useState(false);
  const cleaned = cleanCompanyName(name);

  /** Sends; the answer says whether it worked and, when not, the words for the refusal (and whether the page should reload). */
  async function ask(): Promise<{ done: true } | { done: false; text: string; reload: boolean }> {
    const out = upgrade ? await sendUpgradeRequestAction(upgrade.storeId, name) : await sendCompanyRequestAction(name);
    if (out.status === "done") return { done: true };
    const text = out.status === "refused" ? upgradeBlockText(out) : SEND_REFUSAL_TEXT[out.status];
    return { done: false, text, reload: out.status !== "invalid-name" };
  }

  async function send() {
    setProblem(null);
    const reply = await call(ask);
    setIsAsking(false);
    if (!reply) return;
    if (!reply.done) setProblem(reply.text);
    if (reply.done || reply.reload) router.refresh();
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (isBusy || !cleaned) return;
    if (currentCompany) setIsAsking(true);
    else void send();
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <Input label="Company name" hint="Name it (2 to 60 characters) to send." value={name} maxLength={MAX_COMPANY_NAME} autoComplete="organization" required error={problem ?? undefined} onChange={(e) => setName(e.target.value)} />
      <Button type="submit" loading={isBusy && !isAsking} loadingText="Sending…" disabled={!cleaned}>
        Send request
      </Button>
      {isAsking && cleaned ? (
        <Dialog
          open
          onOpenChange={(open) => !open && setIsAsking(false)}
          title="Request a new company?"
          description={`Requesting ${cleaned} will move you out of ${currentCompany} once Liminal Bloom approves it. You will become the owner of ${cleaned} and will lose access to ${currentCompany}'s stores and people. Other corporate admins can add you back later.`}
        >
          <DialogFooter>
            <Button variant="secondary" autoFocus disabled={isBusy} onClick={() => setIsAsking(false)}>
              Cancel
            </Button>
            <Button loading={isBusy} loadingText="Sending…" onClick={send}>
              Send request
            </Button>
          </DialogFooter>
        </Dialog>
      ) : null}
    </form>
  );
}
