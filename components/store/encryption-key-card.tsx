// The Store panel's Encryption key card (0.7.8 spec 5.3), shown only to someone with `store.settings`: the key's version line and
// a Rotate key button behind a confirm. A refusal (someone else rotated it) shows in the dialog in words, and the page reloads
// so the line matches what the server has. The words never say wrap, seal or master key.

"use client";

import { KeyRound } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { rotateStoreKeyAction } from "@/app/(app)/store/key-actions";
import { ActionDialog } from "@/components/company/action-dialog";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { toast } from "@/lib/toast";

type EncryptionKeyCardProps = {
  /** The version the page showed (sent back, so a rotation made elsewhere is reported); null when the store has no key. */
  version: number | null;
  line: string | null;
};

export function EncryptionKeyCard({ version, line }: EncryptionKeyCardProps) {
  const router = useRouter();
  // The button that opened the dialog (kept in state, not read from a ref during render), so focus goes back to it.
  const [opener, setOpener] = useState<HTMLElement | null>(null);
  const [asking, setAsking] = useState(false);

  async function rotate(): Promise<string | null> {
    const reply = await rotateStoreKeyAction(version);
    if (reply.status === "saved") {
      toast({ tone: "success", title: reply.message });
      return null;
    }
    // The line is out of date: show the reason in the dialog and bring the page up to date behind it.
    router.refresh();
    return reply.message;
  }

  return (
    <Card compact className="mb-6" role="region" aria-labelledby="encryption-key-heading">
      <h2 id="encryption-key-heading" className="mb-3 text-lg font-semibold text-ink">
        Encryption key
      </h2>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="flex min-w-0 items-center gap-2 text-sm text-ink-muted">
          <KeyRound aria-hidden="true" strokeWidth={1.75} className="size-4 shrink-0" />
          <span>{line ?? "This store has no encryption key to rotate."}</span>
        </p>
        {version !== null ? (
          <Button
            variant="secondary"
            onClick={(event) => {
              setOpener(event.currentTarget);
              setAsking(true);
            }}
          >
            Rotate key
          </Button>
        ) : null}
      </div>
      {asking ? (
        <ActionDialog
          title="Rotate the store's key?"
          description="Saved secrets are locked again with a new key. Nobody is signed out and nothing else changes."
          confirm="Rotate key"
          loadingText="Rotating"
          opener={opener}
          onClose={() => setAsking(false)}
          run={rotate}
        />
      ) : null}
    </Card>
  );
}
