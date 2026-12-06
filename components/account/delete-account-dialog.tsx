// The Delete account dialog (0.8.10.5): what goes and what stays, the account's email typed to confirm, the password, and the
// current authenticator code only when the app is on. The button waits for the email; the server checks everything again and
// answers in words inside the dialog. When something blocks the delete, the dialog lists what, with a link to deal with it.

"use client";

import Link from "next/link";
import { useState } from "react";

import { ActionDialog } from "@/components/company/action-dialog";
import { Input } from "@/components/ui/input";
import { blockerLines, emailMatches, hasBlockers, type Blockers, type DeleteAccountReply } from "@/lib/account/delete-rules";

type Props = {
  email: string;
  /** True when the authenticator app is on: the dialog asks for a current code. */
  askCode: boolean;
  opener: HTMLElement | null;
  onClose: () => void;
  submit: (fields: { typedEmail: string; password: string; code: string }) => Promise<DeleteAccountReply>;
  onDeleted: () => void;
};

const WHAT_GOES = "your account and sign-in methods, your personal schedules and who they are shared with, your help requests, and your access to every store. Invitations you sent that are still open are cancelled.";
const WHAT_STAYS = "work you did in a store stays with the store, under your name.";

/** Where each kind of blocker is dealt with. */
function BlockerList({ blockers }: { blockers: Blockers }) {
  const lines = blockerLines(blockers);
  const links = [
    blockers.owns.length > 0 ? { href: "/company", label: "Open Company" } : null,
    [...blockers.onlyManager, ...blockers.onlyMember].some((n) => !blockers.paused.includes(n)) ? { href: "/store", label: "Open Store" } : null,
    blockers.paused.length > 0 ? { href: "/help", label: "Open Help" } : null,
  ].filter((link): link is { href: string; label: string } => link !== null);
  return (
    <div role="group" aria-label="What is in the way" className="flex flex-col gap-2 rounded-md border border-line bg-raised p-3 text-sm text-ink">
      <ul className="flex flex-col gap-2">
        {lines.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      {links.length > 0 ? (
        <p className="-mb-2 flex flex-wrap gap-x-4">
          {links.map((link) => (
            <Link key={link.href} href={link.href} className="inline-flex min-h-11 min-w-11 items-center underline underline-offset-2">
              {link.label}
            </Link>
          ))}
        </p>
      ) : null}
    </div>
  );
}

export function DeleteAccountDialog({ email, askCode, opener, onClose, submit, onDeleted }: Props) {
  const [typedEmail, setTypedEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [blockers, setBlockers] = useState<Blockers | null>(null);
  const ready = emailMatches(typedEmail, email) && password !== "" && (!askCode || code.trim() !== "");

  return (
    <ActionDialog
      title="Delete account"
      description={`This deletes ${WHAT_GOES} It can't be undone. Also: ${WHAT_STAYS}`}
      confirm="Delete account"
      loadingText="Deleting…"
      danger
      ready={ready}
      opener={opener}
      onClose={onClose}
      onDone={() => undefined}
      run={async () => {
        const reply = await submit({ typedEmail, password, code });
        if (reply.status === "deleted") {
          onDeleted();
          return null;
        }
        if (reply.status === "blocked") {
          setBlockers(reply.blockers);
          return "You can't delete your account yet.";
        }
        setBlockers(null);
        return reply.message;
      }}
    >
      {blockers && hasBlockers(blockers) ? <BlockerList blockers={blockers} /> : null}
      <Input label="Type your email to confirm" placeholder={email} value={typedEmail} onChange={(e) => setTypedEmail(e.target.value)} autoComplete="off" spellCheck={false} />
      <Input type="password" label="Your password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
      {askCode ? <Input label="Authenticator code" inputMode="numeric" autoComplete="one-time-code" hint="The 6 digits your app shows now." value={code} onChange={(e) => setCode(e.target.value)} /> : null}
    </ActionDialog>
  );
}
