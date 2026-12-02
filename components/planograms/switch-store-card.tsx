// The member link opened in the wrong store (0.7.6 spec §4.2): say where the planogram is and offer the switch.
// No switch happens on GET; the button runs the same switch the store menu does, then the page reloads into it.

"use client";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useSwitchStore } from "@/components/shell/use-switch-store";

export function SwitchStoreCard({ activeStoreId, store }: { activeStoreId: string; store: { id: string; name: string } }) {
  const { switchingTo, switchTo } = useSwitchStore(activeStoreId);
  return (
    <Card>
      <div className="flex flex-col gap-3">
        <p className="text-ink">
          This planogram is in <strong>{store.name}</strong>.
        </p>
        <div>
          <Button onClick={() => switchTo(store.id)} loading={switchingTo !== null} loadingText="Switching…">
            Switch to {store.name}
          </Button>
        </div>
      </div>
    </Card>
  );
}
