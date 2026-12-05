// What the invite result says about the email (0.8.4 spec 4.3): the same words whether or not the address has an account.

export function emailedLine(email: string, emailed: boolean | "limited"): string {
  if (emailed === true) return `We emailed ${email}. You can also send them this link.`;
  if (emailed === "limited") return `We couldn't email ${email} just now (too many emails). Send them this link yourself.`;
  return `Send this link to ${email}.`;
}
