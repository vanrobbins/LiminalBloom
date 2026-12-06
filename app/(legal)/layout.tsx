// The legal pages: no app shell, a narrow reading column, the corner theme toggle and a way back. Public, signed out or in.

import Link from "next/link";

import { CornerThemeToggle } from "@/components/corner-theme-toggle";
import { DraftNote } from "@/components/legal/draft-note";
import { LegalProse } from "@/components/legal/legal-prose";

export default function LegalLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <CornerThemeToggle />
      <main className="mx-auto w-full max-w-2xl px-6 py-12 md:py-16">
        <Link href="/" className="mb-8 inline-flex min-h-11 items-center text-sm text-ink-muted underline underline-offset-2">
          Back to Liminal Bloom
        </Link>
        <DraftNote />
        <LegalProse>{children}</LegalProse>
      </main>
    </>
  );
}
