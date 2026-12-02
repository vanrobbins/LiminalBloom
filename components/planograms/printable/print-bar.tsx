// The on-screen bar over a print page (0.7.6 spec §6.2): Back, Print, and the product key on or off. Hidden in print.

"use client";

import { ArrowLeft, Printer } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";

export function PrintBar({ backHref, backLabel, keyOn, keyHref }: { backHref: string; backLabel: string; keyOn: boolean; keyHref: string }) {
  return (
    <nav data-print-hidden aria-label="Print options" className="mb-4 flex flex-wrap items-center gap-3 border-b border-line-subtle pb-3 print:hidden">
      <Button asChild icon variant="secondary">
        <Link href={backHref} aria-label={backLabel}>
          <ArrowLeft aria-hidden="true" strokeWidth={1.75} className="size-5" />
        </Link>
      </Button>
      <Button icon onClick={() => window.print()} aria-label="Print">
        <Printer aria-hidden="true" strokeWidth={1.75} className="size-5" />
      </Button>
      <Link href={keyHref} className="min-h-11 content-center text-ink underline underline-offset-4" aria-label={`Product key ${keyOn ? "on" : "off"}. Turn ${keyOn ? "off" : "on"}`}>
        Product key: {keyOn ? "on" : "off"}
      </Link>
    </nav>
  );
}
