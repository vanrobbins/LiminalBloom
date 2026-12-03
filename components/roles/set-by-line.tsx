// The line under a company-wide copy's name (spec 0.7.1d, 5.2): "Set by Acme". A company
// person gets it as a link to the Company page's roles; a store person gets plain text.

import Link from "next/link";

export function SetByLine({ company, linked }: { company: string; linked: boolean }) {
  const text = `Set by ${company}`;
  return linked ? <Link href="/company/roles" className="inline-flex min-h-11 items-center whitespace-nowrap underline decoration-line-subtle underline-offset-2">{text}</Link> : <>{text}</>;
}
