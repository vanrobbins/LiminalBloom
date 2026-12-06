// What Delete account may say and when the typed email counts (0.8.10.5 spec). Pure, so the dialog, the actions and the tests share it.

export type Blockers = {
  /** Companies this person owns: they hand ownership to a corporate admin on the Company page first. */
  owns: string[];
  /** Standalone stores where they are the only Store Manager and other people work there. */
  onlyManager: string[];
  /** Standalone stores where they are the only member (delete the store first). */
  onlyMember: string[];
  /** They are the last Liminal Bloom admin. */
  lastAdmin: boolean;
  /** Names from the two store lists above that are paused: the person cannot open them, so Help sorts them out. */
  paused: string[];
};

export const NO_BLOCKERS: Blockers = { owns: [], onlyManager: [], onlyMember: [], lastAdmin: false, paused: [] };

export const hasBlockers = (b: Blockers) => b.owns.length + b.onlyManager.length + b.onlyMember.length > 0 || b.lastAdmin;

/** Trimmed and case ignored, on the server too. An empty value never matches. */
export function emailMatches(typed: unknown, actual: string): boolean {
  return typeof typed === "string" && typed.trim() !== "" && typed.trim().toLowerCase() === actual.trim().toLowerCase();
}

const list = (names: string[]) => names.join(", ");

/** One sentence per blocker, naming up to three of each. */
export function blockerLines(b: Blockers): string[] {
  const lines: string[] = [];
  if (b.owns.length > 0) lines.push(`You own ${list(b.owns)}. Hand ownership to a corporate admin on the Company page first.`);
  const live = (names: string[]) => names.filter((n) => !b.paused.includes(n));
  const onlyManager = live(b.onlyManager);
  const onlyMember = live(b.onlyMember);
  const paused = [...new Set([...b.onlyManager, ...b.onlyMember].filter((n) => b.paused.includes(n)))];
  if (onlyManager.length > 0) lines.push(`You are the only Store Manager of ${list(onlyManager)}, and other people work there. Make someone else a Store Manager first.`);
  if (onlyMember.length > 0) lines.push(`You are the only person in ${list(onlyMember)}. Delete the store first, or invite someone to take it over.`);
  if (paused.length > 0) lines.push(`${list(paused)} ${paused.length === 1 ? "is" : "are"} paused, so you can't open ${paused.length === 1 ? "it" : "them"}. Ask Help to sort it out first.`);
  if (b.lastAdmin) lines.push("You are the last Liminal Bloom admin. Add another admin first.");
  return lines;
}

export const ACCOUNT_DELETE_TEXT = {
  email: "That email doesn't match.",
  password: "That password isn't right.",
  code: "That code isn't right.",
  locked: "Too many wrong tries. Wait a few minutes and try again.",
  tooMany: "Too many tries this hour. Try again later.",
  changed: "Something changed on your account. Reload and try again.",
  input: "Type your email and your password.",
  verify: "Confirm it's you first: sign in again with your second step, then try again.",
  failed: "That didn't work. Try again.",
} as const;

export type DeleteAccountReply =
  | { status: "deleted" }
  | { status: "blocked"; blockers: Blockers }
  | { status: "refused"; message: string; field?: "email" | "password" | "code" };
