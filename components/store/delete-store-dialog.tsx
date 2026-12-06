// The dialog every way of deleting a store shares (0.8.10 spec §2, §6): what goes, the store's name typed to confirm, and the password
// (a person) or a reason (a Liminal Bloom admin, who is already stepped up). The Delete button stays off until the name matches; the
// server checks it again, and the password, and answers in words that show in the dialog.

"use client";

import { useState } from "react";

import { ActionDialog } from "@/components/company/action-dialog";
import { Input } from "@/components/ui/input";
import { nameMatches, whatGoes, type DeleteReply } from "@/lib/stores/delete-rules";
import type { StoreDeletionCounts } from "@/db/schema/stores";

export type DeleteFields = { typedName: string; password: string; reason: string };

type DeleteStoreDialogProps = {
  storeName: string;
  /** What the dialog counts: null for a company store, whose catalog stays. */
  counts: StoreDeletionCounts | null;
  inCompany: boolean;
  /** Who is asked: the password, or the admin's reason. */
  ask: "password" | "reason";
  opener: HTMLElement | null;
  onClose: () => void;
  submit: (fields: DeleteFields) => Promise<DeleteReply>;
  /** After the store is gone: the caller moves on (toast, next store). */
  onDeleted: (name: string) => void;
};

export function DeleteStoreDialog({ storeName, counts, inCompany, ask, opener, onClose, submit, onDeleted }: DeleteStoreDialogProps) {
  const [typedName, setTypedName] = useState("");
  const [password, setPassword] = useState("");
  const [reason, setReason] = useState("");
  const ready = nameMatches(typedName, storeName) && (ask === "password" ? password !== "" : reason.trim().length >= 5);

  return (
    <ActionDialog
      title="Delete store"
      description={`This deletes ${storeName} for everyone: ${whatGoes(counts, inCompany)}. It can't be undone.`}
      confirm="Delete store"
      loadingText="Deleting…"
      danger
      ready={ready}
      opener={opener}
      onClose={onClose}
      onDone={() => undefined}
      run={async () => {
        const reply = await submit({ typedName, password, reason });
        if (reply.status === "deleted") {
          onDeleted(reply.name);
          return null;
        }
        return reply.message;
      }}
    >
      <Input label="Type the store's name to confirm" placeholder={storeName} value={typedName} onChange={(e) => setTypedName(e.target.value)} autoComplete="off" spellCheck={false} />
      {ask === "password" ? (
        <Input type="password" label="Your password" value={password} onChange={(e) => setPassword(e.target.value)} />
      ) : (
        <Input label="Reason" hint="Shown in the log, 5 to 500 characters." value={reason} onChange={(e) => setReason(e.target.value)} autoComplete="off" />
      )}
    </ActionDialog>
  );
}
