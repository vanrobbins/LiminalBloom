// The seven mails: plain text plus a small inline-styled HTML body (no React Email). Names and links reach
// HTML only through `esc`. No user-chosen name is in a subject, and a name that looks like a link or email address is replaced with generic words.

import type { Mail } from "./types";

const ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

export function esc(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ESCAPES[c]);
}

const LINKISH = /:\/\/|www\.|@|[^\s.]+\.[^\s.]{2,}/i;

/** A name that looks like a link or an email address would be auto-linked by mail clients: send `fallback` instead. */
export function safeName(name: string, fallback: string): string {
  return LINKISH.test(name) ? fallback : name;
}

/** Every mail ends with this (0.8.10.5): where the policy lives. A fixed address: the mailer has no request to read a host from. */
export const PRIVACY_URL = "https://liminalbloom.app/privacy";
const INVITE_WHY = "\nYou got this because someone typed your email address. If you don't know them, ignore it and nothing happens.";
const SHARE_WHY = "\nYou got this because someone typed your email address. If you don't know them, ignore it and nothing is shared with you.";
const footerText = `\n\nHow we handle your data: ${PRIVACY_URL}`;

function page(lines: string[], action?: { label: string; url: string }): string {
  const body = lines.map((l) => `<p style="margin:0 0 16px">${l}</p>`).join("");
  const button = action
    ? `<p style="margin:0 0 16px"><a href="${esc(action.url)}" style="display:inline-block;padding:10px 18px;background:#1f2937;color:#ffffff;border-radius:6px;text-decoration:none">${esc(action.label)}</a></p>` +
      `<p style="margin:0 0 16px;color:#6b7280;font-size:13px">Or paste this link into your browser: ${esc(action.url)}</p>`
    : "";
  const footer = `<p style="margin:24px 0 0;color:#6b7280;font-size:13px">How we handle your data: <a href="${PRIVACY_URL}" style="color:#6b7280">Privacy Policy</a></p>`;
  return `<div style="font-family:system-ui,sans-serif;font-size:15px;line-height:1.5;color:#111827;max-width:480px">${body}${button}${footer}</div>`;
}

export function verifyEmail(input: { to: string; url: string }): Mail {
  return {
    kind: "verify",
    to: input.to,
    url: input.url,
    subject: "Confirm your email for Liminal Bloom",
    text: `Open this link to confirm your email for Liminal Bloom:\n${input.url}\n\nIf you didn't ask for this, ignore this email.${footerText}`,
    html: page(["Confirm your email for Liminal Bloom.", "If you didn't ask for this, ignore this email."], { label: "Confirm your email", url: input.url }),
  };
}

export function resetPassword(input: { to: string; url: string }): Mail {
  return {
    kind: "reset",
    to: input.to,
    url: input.url,
    subject: "Reset your Liminal Bloom password",
    text: `Open this link to set a new password:\n${input.url}\n\nIf you didn't ask for this, ignore this email. Your password stays the same.${footerText}`,
    html: page(["Set a new password for Liminal Bloom.", "If you didn't ask for this, ignore this email. Your password stays the same."], { label: "Set a new password", url: input.url }),
  };
}

export function storeInvite(input: { to: string; inviter: string; store: string; role: string; url: string }): Mail {
  const inviter = safeName(input.inviter, "Someone");
  const store = safeName(input.store, "a store");
  const line = `${inviter} invited you to ${store} as ${input.role}.`;
  return {
    kind: "invite-store",
    to: input.to,
    url: input.url,
    subject: "You were invited to a store on Liminal Bloom",
    text: `${line} Open the invitation: ${input.url}\nIt works for 48 hours.${INVITE_WHY}${footerText}`,
    html: page([esc(line), "It works for 48 hours.", INVITE_WHY.trim()], { label: "Open the invitation", url: input.url }),
  };
}

export function companyInvite(input: { to: string; inviter: string; company: string; url: string }): Mail {
  const inviter = safeName(input.inviter, "Someone");
  const company = safeName(input.company, "a company");
  const line = `${inviter} invited you to ${company}.`;
  return {
    kind: "invite-company",
    to: input.to,
    url: input.url,
    subject: "You were invited to a company on Liminal Bloom",
    text: `${line} Open the invitation: ${input.url}\nIt works for 48 hours.${INVITE_WHY}${footerText}`,
    html: page([esc(line), "It works for 48 hours.", INVITE_WHY.trim()], { label: "Open the invitation", url: input.url }),
  };
}

export function signInCode(input: { to: string; code: string }): Mail {
  return {
    kind: "sign-in-code",
    to: input.to,
    subject: "Your Liminal Bloom sign-in code",
    text: `Your sign-in code is ${input.code}. It works for 5 minutes.\n\nIf you didn't ask for it, ignore this email.${footerText}`,
    html: page([`Your sign-in code is <strong style="font-size:20px;letter-spacing:2px">${esc(input.code)}</strong>. It works for 5 minutes.`, "If you didn't ask for it, ignore this email."]),
  };
}

export function scheduleShare(input: { to: string; sharer: string; schedule: string; role: string; url: string }): Mail {
  const sharer = safeName(input.sharer, "Someone");
  const schedule = safeName(input.schedule, "a schedule");
  const line = `${sharer} shared the schedule ${schedule} with you (${input.role}).`;
  return {
    kind: "share-schedule",
    to: input.to,
    url: input.url,
    subject: "A schedule was shared with you on Liminal Bloom",
    text: `${line} Open it: ${input.url}
Sign in with this email address to see it.${SHARE_WHY}${footerText}`,
    html: page([esc(line), "Sign in with this email address to see it.", SHARE_WHY.trim()], { label: "Open the schedule", url: input.url }),
  };
}

/** Sent after Delete account has committed (0.8.10.5), to the address the account had. No link: there is nothing left to open. */
export function accountDeleted(input: { to: string }): Mail {
  const lines = [
    "Your Liminal Bloom account was deleted. Your sign-in methods and personal schedules are gone.",
    "Work you did inside a store stays with that store, under your name.",
    "If you didn't do this, someone else had your password. You can make a new account with a new password.",
  ];
  return {
    kind: "account-deleted",
    to: input.to,
    subject: "Your Liminal Bloom account was deleted",
    text: lines.join("\n\n") + footerText,
    html: page(lines),
  };
}
