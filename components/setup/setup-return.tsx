// "Back to setup" (0.8.9 spec §4.4): one line under a step's page header when the page was opened from /setup. The flag is
// `?setup=1` and nothing else counts; the link is the constant /setup, never a path taken from the URL.

import Link from "next/link";

type Flag = string | string[] | undefined;

/** True only for exactly `?setup=1`. */
export const fromSetup = (flag: Flag): boolean => flag === "1";

export function SetupReturn({ flag }: { flag: Flag }) {
  if (!fromSetup(flag)) return null;
  return (
    <nav aria-label="Store setup" className="mt-3 mb-3 flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 rounded-md border border-line-subtle bg-raised px-3 text-sm text-ink-muted md:mt-0">
      <span>Store setup</span>
      <Link href="/setup" className="inline-flex min-h-11 items-center text-ink underline">
        Back to setup
      </Link>
    </nav>
  );
}
