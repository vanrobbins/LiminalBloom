// An email address that breaks at its own punctuation rather than mid-word.
// A line break is allowed after the "@" and before each "." (spec 0.7.9 F-U2),
// so `first.last@example.co.uk` wraps between parts. `wrap-break-word` stays as
// the last resort for a single part too long to fit.

import type { ReactNode } from "react";

/** The address split into pieces at "@" (kept on the left) and before each "." , with a break opportunity between pieces. */
function withBreaks(email: string): ReactNode[] {
  const pieces = email.split(/(?<=@)|(?=\.)/);
  return pieces.flatMap((piece, index) => (index === 0 ? [piece] : [<wbr key={`wbr-${index}`} />, piece]));
}

export function EmailText({ email, className = "" }: { email: string; className?: string }) {
  return <span className={`${className} wrap-break-word`.trim()}>{withBreaks(email)}</span>;
}
