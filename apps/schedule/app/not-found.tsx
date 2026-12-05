import Link from "next/link";

import { Button } from "@liminal-bloom/ui/button";

import { PageCard } from "@/components/page-card";

export default function NotFound() {
  return (
    <PageCard>
      <p className="text-base text-ink">That page does not exist.</p>
      <Button asChild>
        <Link href="/">Go to Schedules</Link>
      </Button>
    </PageCard>
  );
}
