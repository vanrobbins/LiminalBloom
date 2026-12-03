// When a page throws and nothing nearer caught it. Next 16 passes `retry`, not `reset`; the one way out is Home,
// a full page load (a plain link), which also drops the failed state
// (node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/error.md).

"use client";

import { useEffect } from "react";

import { PageShell } from "@/components/invite/page-shell";
import { Button } from "@/components/ui/button";

export default function RootError({ error }: { error: Error & { digest?: string } }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <PageShell>
      <p role="alert" className="text-base text-ink">Something went wrong on our side.</p>
      <Button asChild>
        <a href="/home">Go to Home</a>
      </Button>
    </PageShell>
  );
}
