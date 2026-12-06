// What an admin server action answers and what the dialog says for each refusal (spec 0.7.1 7.4, 12). Pure:
// the actions return only a status (no ids or rows cross), and the words live here so every dialog says the
// same thing. `final` means the dialog's picture is out of date for good: its confirm turns off and closing
// it reloads the page.

import type { AdminActor } from "./events";

export type ReplyStatus = "done" | "forbidden" | "invalid-reason" | "invalid" | "gone" | "already" | "admin" | "not-on" | "last" | "no-account" | "owner" | "slug-taken" | "not-pending" | "invalid-body" | "too-many-messages" | "closed" | "company" | "store-gone" | "store-paused" | "store-changed" | "member-elsewhere" | "roles-order" | "role-name";
export type AdminReply = { status: ReplyStatus };

export const REPLY_TEXT: Record<Exclude<ReplyStatus, "done">, { message: string; final: boolean }> = {
  forbidden: { message: "Your admin access needs a fresh check. Reload the page and verify again.", final: true },
  "invalid-reason": { message: "Give a reason of 5 to 500 characters.", final: false },
  invalid: { message: "That can't be done. Close and look again.", final: true },
  gone: { message: "That isn't there anymore. Close and look again.", final: true },
  already: { message: "That has already changed. Close and look again.", final: true },
  admin: { message: "A Liminal Bloom admin's two-step sign-in can only be reset with the script.", final: true },
  "not-on": { message: "They don't have two-step sign-in on.", final: true },
  last: { message: "That's the last admin. Add another first.", final: false },
  "no-account": { message: "No account has that email. They need to sign up first.", final: false },
  owner: { message: "They own a company. They must hand it to a corporate admin first.", final: true },
  "slug-taken": { message: "A company with that name already exists. Reject, or ask them to rename.", final: true },
  "not-pending": { message: "That request has been decided. Close and look again.", final: true },
  "invalid-body": { message: "Write a message of 1 to 2000 characters.", final: false },
  "too-many-messages": { message: "This thread is full. Close it and start a new one.", final: true },
  closed: { message: "That thread is closed.", final: true },
  "store-gone": { message: "That store has been deleted, so there is nothing to upgrade. Reject the request.", final: true },
  "store-paused": { message: "The store is paused. Restore it first, or reject the request.", final: false },
  "store-changed": { message: "The store changed since the request: it is part of a company now, or the person is no longer its Store Manager. Reject the request.", final: true },
  "member-elsewhere": { message: "Someone in the store belongs to another company. Reject the request, or ask the person to remove them first.", final: false },
  "roles-order": { message: "The store's custom roles can't be placed on a company's role list as they are. Reject the request, or ask the person to fix the roles.", final: false },
  "role-name": { message: "One of the store's custom roles has the same name as a built-in role (Store Manager, Sales Associate and so on), so it can't become a company-wide role. Reject the request, or ask the person to rename that role.", final: false },
  company: { message: "This store belongs to a company, and the company decides who manages it. Close and look again.", final: true },
};

/** The refusal's text for a dialog, with the action's own wording where it has one. */
export function replyText(status: Exclude<ReplyStatus, "done">, own: Partial<Record<ReplyStatus, string>> = {}): { message: string; final: boolean } {
  const base = REPLY_TEXT[status];
  return { message: own[status] ?? base.message, final: base.final };
}

/** What crosses to the browser: the status and nothing else (no email, name or count the library returned). */
export const replyOf = (outcome: { status: ReplyStatus }): AdminReply => ({ status: outcome.status });

/** The actor an action passes to lib/admin: the admin its guard returned. */
export const actorOf = (admin: { userId: string; name: string }): AdminActor => ({ userId: admin.userId, name: admin.name });

/** An id from the browser: non-empty text of a sane length, or null. */
export const idOf = (raw: unknown): string | null => (typeof raw === "string" && raw !== "" && raw.length <= 200 ? raw : null);
