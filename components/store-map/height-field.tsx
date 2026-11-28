// A fixture's height (0.7.1c spec §4.1): the same feet-and-inches input as width and
// depth. Racks, frame racks and wall bays must have one, so it can't be cleared;
// anything else may have none (it draws nothing), and says so until one is typed.

"use client";

import { Button } from "@/components/ui/button";
import { FeetInchesInput } from "@/components/ui/feet-inches-input";
import { FIXTURE_RULES } from "@/lib/layout/fixtures";
import { MAX_FIXTURE_HEIGHT, MIN_FIXTURE_HEIGHT } from "@/lib/layout/limits";
import type { Fixture } from "@/lib/layout/types";

type HeightFieldProps = { fixture: Fixture; onChange: (height: number | null) => void };

export function HeightField({ fixture, onChange }: HeightFieldProps) {
  const required = FIXTURE_RULES[fixture.type].height !== undefined;
  return (
    <div className="flex flex-col gap-1">
      <FeetInchesInput
        key={`h:${fixture.id}:${fixture.height ?? "none"}`}
        label="Height"
        value={fixture.height ?? 0}
        min={MIN_FIXTURE_HEIGHT}
        max={MAX_FIXTURE_HEIGHT}
        onCommit={onChange}
      />
      {fixture.height === null ? (
        <p className="text-sm text-ink-muted">No height set.</p>
      ) : required ? null : (
        <Button variant="secondary" className="self-start" onClick={() => onChange(null)}>
          Clear height
        </Button>
      )}
    </div>
  );
}
