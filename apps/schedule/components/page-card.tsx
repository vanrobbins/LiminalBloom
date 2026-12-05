// The centred card the not-found and error pages share.

import { Card } from "@liminal-bloom/ui/card";

export function PageCard({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-surface px-4 py-16">
      <Card className="flex w-full max-w-sm flex-col gap-4">{children}</Card>
    </main>
  );
}
