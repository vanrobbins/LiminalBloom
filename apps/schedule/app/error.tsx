// When a page throws and nothing nearer caught it. The way out is a plain link (a full load drops the failed state).

"use client";

import Link from "next/link";
import { useEffect } from "react";

import { Button } from "@liminal-bloom/ui/button";

import { PageCard } from "@/components/page-card";

export default function RootError({ error }: { error: Error & { digest?: string } }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <PageCard>
      <p role="alert" className="text-base text-ink">Something went wrong on our side.</p>
      <Button asChild>
        <Link href="/">Go to Schedules</Link>
      </Button>
    </PageCard>
  );
}
