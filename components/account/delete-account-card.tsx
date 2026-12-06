// The foot card of /account and /agree: "Delete account" behind its dialog (0.8.10.5). On success the person is told in a toast, and
// lands on the landing page signed out (the server has already cleared the cookies).

"use client";

import { Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { DeleteAccountReply } from "@/lib/account/delete-rules";
import { toast } from "@/lib/toast";

import { DeleteAccountDialog } from "./delete-account-dialog";

export type DeleteAccountAction = (typedEmail: string, password: string, code?: string) => Promise<DeleteAccountReply>;

/** `bare` is for a place that is already a card (the two-step setup page): no card of its own. */
export function DeleteAccountCard({ email, askCode, action, bare = false }: { email: string; askCode: boolean; action: DeleteAccountAction; bare?: boolean }) {
  const router = useRouter();
  const [opener, setOpener] = useState<HTMLElement | null>(null);
  const [asking, setAsking] = useState(false);

  const Frame = bare ? "div" : Card;
  return (
    <Frame {...(bare ? { className: "flex flex-col gap-3" } : { compact: true })} role="region" aria-labelledby="delete-account-heading">
      <h2 id="delete-account-heading" className={`${bare ? "" : "mb-3 "}text-lg font-semibold text-ink`}>
        Delete account
      </h2>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="min-w-0 text-sm text-ink-muted">Removes your sign-in and your access. It can&apos;t be undone.</p>
        <Button
          variant="quiet-danger"
          onClick={(event) => {
            setOpener(event.currentTarget);
            setAsking(true);
          }}
        >
          <Trash2 aria-hidden="true" strokeWidth={1.75} className="size-4" />
          Delete account
        </Button>
      </div>
      {asking ? (
        <DeleteAccountDialog
          email={email}
          askCode={askCode}
          opener={opener}
          onClose={() => setAsking(false)}
          submit={({ typedEmail, password, code }) => action(typedEmail, password, askCode ? code : undefined)}
          onDeleted={() => {
            toast({ tone: "success", title: "Your account was deleted." });
            router.replace("/");
            router.refresh();
          }}
        />
      ) : null}
    </Frame>
  );
}
