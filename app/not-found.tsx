// The page for any address that matches nothing, including /admin/* for someone who is not an admin
// (so it never hints that the page exists). One sentence and the way home.

import Link from "next/link";

import { PageShell } from "@/components/invite/page-shell";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <PageShell>
      <p className="text-base text-ink">That page does not exist.</p>
      <Button asChild>
        <Link href="/home">Go to Home</Link>
      </Button>
    </PageShell>
  );
}
