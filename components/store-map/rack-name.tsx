// A rack's own name (run names spec §2). Outside a run it is the Name field.
// In a run a rack goes by the run, so the field is tucked away: a link opens
// it, and a named rack can go back to the run's name.

"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { shownName } from "@/lib/layout/run-names";
import type { Fixture, Layout } from "@/lib/layout/types";

import { NameField } from "./name-field";

type RackNameProps = { layout: Layout; fixture: Fixture; onName: (name: string | null) => void };

export function RackName({ layout, fixture, onName }: RackNameProps) {
  const [asking, setAsking] = useState(false);
  const shown = shownName(layout.frameRuns, fixture);
  const field = <NameField key={`${fixture.id}:${fixture.name}`} label="Fixture name" value={shown} onCommit={onName} />;
  if (fixture.runId === null) return field;
  if (fixture.name !== null || asking) {
    return (
      <div className="flex flex-col gap-1">
        {field}
        <Button variant="ghost" className="self-start" onClick={() => { setAsking(false); if (fixture.name !== null) onName(null); }}>
          {"Use the run's name"}
        </Button>
      </div>
    );
  }
  return (
    <Button variant="ghost" className="self-start" onClick={() => setAsking(true)}>
      Give this rack its own name
    </Button>
  );
}
