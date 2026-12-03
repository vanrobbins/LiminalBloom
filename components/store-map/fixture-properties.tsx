// A fixture's name, size, rotation, display sides, lower tables and run. Every
// field works without dragging (spec §10). Curve and the planogram grid are
// folded behind a line each, so the panel opens on what is changed most
// (DECISIONS 11-11).

"use client";

import { Copy, RotateCw, Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Fold } from "@/components/ui/fold";
import { FeetInchesInput } from "@/components/ui/feet-inches-input";
import { NumberField } from "@/components/ui/number-field";
import { FIXTURE_RULES } from "@/lib/layout/fixtures";
import { formatLength } from "@/lib/layout/format";
import { MAX_FIXTURE_SIZE, MIN_FIXTURE_SIZE } from "@/lib/layout/limits";
import { shownName } from "@/lib/layout/run-names";
import { isRunType } from "@/lib/layout/runs";
import type { SessionAction } from "@/lib/layout/session";
import type { Fixture, Layout } from "@/lib/layout/types";

import { CornerFit } from "./corner-fit";
import { CurveField } from "./curve-field";
import { HeightField } from "./height-field";
import { FaceSettings } from "./face-settings";
import { LowerTables } from "./lower-tables";
import { RackName } from "./rack-name";
import { RunControls } from "./run-controls";
import { usePanelFold } from "./use-panel-fold";

type FixturePropertiesProps = { layout: Layout; fixture: Fixture; dispatch: (action: SessionAction) => void };

export function FixtureProperties({ layout, fixture, dispatch }: FixturePropertiesProps) {
  const rule = FIXTURE_RULES[fixture.type];
  const isLower = fixture.tableSetId !== null;
  const set = layout.tableSets.find((s) => s.upperFixtureId === fixture.id);
  const lowers = set ? layout.fixtures.filter((f) => f.tableSetId === set.id) : [];
  const upperId = layout.tableSets.find((s) => s.id === fixture.tableSetId)?.upperFixtureId;
  const upper = layout.fixtures.find((f) => f.id === upperId);
  const faces = layout.faces.filter((face) => face.fixtureId === fixture.id);
  const curveFold = usePanelFold("curve", fixture.curve !== 0);
  const curveNow = fixture.curve === 0 ? "Straight" : `${formatLength(Math.abs(fixture.curve))} toward the ${fixture.curve > 0 ? "front" : "back"}`;
  const update = (changes: Partial<Pick<Fixture, "name" | "width" | "depth" | "height" | "rotation" | "curve">>) =>
    dispatch({ type: "command", command: { type: "updateFixture", id: fixture.id, changes } });
  // A rack in a run gets its run controls (and the run's Name field) right under the header; elsewhere they stay last.
  const runControls = isRunType(fixture.type) ? <RunControls layout={layout} rack={fixture} dispatch={dispatch} /> : null;
  const inRun = fixture.runId !== null;

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h2 className="text-lg font-semibold text-ink max-md:hidden">{shownName(layout.frameRuns, fixture)}</h2>
        <p className="text-sm text-ink-muted">
          {rule.label}
          {upper ? ` · part of ${upper.name ?? ""}` : ""}
        </p>
      </div>
      {inRun ? runControls : null}
      {!isLower ? (
        <RackName layout={layout} fixture={fixture} onName={(name) => update({ name })} />
      ) : null}
      <FeetInchesInput
        key={`w:${fixture.id}:${fixture.width}`}
        label={isLower ? "Length" : fixture.curve !== 0 ? "Width along the curve" : "Width"}
        value={fixture.width}
        min={MIN_FIXTURE_SIZE}
        max={MAX_FIXTURE_SIZE}
        onCommit={(width) => update({ width })}
      />
      <FeetInchesInput
        key={`d:${fixture.id}:${fixture.depth}`}
        label="Depth"
        value={fixture.depth}
        min={MIN_FIXTURE_SIZE}
        max={MAX_FIXTURE_SIZE}
        onCommit={(depth) => update({ depth })}
      />
      <HeightField fixture={fixture} onChange={(height) => update({ height })} />
      {rule.curves ? (
        <Fold title="Curve" summary={curveNow} open={curveFold.open} onToggle={curveFold.toggle}>
          <CurveField fixture={fixture} onChange={(curve) => update({ curve })} />
        </Fold>
      ) : null}
      {fixture.type === "wall_bay" ? <CornerFit layout={layout} fixture={fixture} dispatch={dispatch} /> : null}
      {!isLower ? (
        <div className="flex items-end gap-2">
          <div className="flex-1">
            <NumberField
              key={`r:${fixture.id}:${fixture.rotation}`}
              label="Rotation"
              value={fixture.rotation}
              min={0}
              max={359}
              suffix="°"
              onCommit={(rotation) => update({ rotation })}
            />
          </div>
          <Button icon variant="secondary" onClick={() => update({ rotation: fixture.rotation + 90 })} aria-label="Rotate 90°">
            <RotateCw aria-hidden="true" strokeWidth={1.75} className="size-5" />
          </Button>
        </div>
      ) : null}
      {rule.faces.length > 0 ? <FaceSettings fixture={fixture} faces={faces} dispatch={dispatch} /> : null}
      {fixture.type === "table" && !isLower ? <LowerTables table={fixture} lowers={lowers} dispatch={dispatch} /> : null}
      {inRun ? null : runControls}
      <div className="flex flex-wrap gap-2">
        {!isLower ? (
          <Button icon variant="secondary" onClick={() => dispatch({ type: "duplicate" })} aria-label="Duplicate">
            <Copy aria-hidden="true" strokeWidth={1.75} className="size-5" />
          </Button>
        ) : null}
        <Button icon variant="danger" onClick={() => dispatch({ type: "command", command: { type: "delete", ids: [fixture.id] } })} aria-label={isLower ? "Remove lower table" : "Delete"}>
          <Trash2 aria-hidden="true" strokeWidth={1.75} className="size-5" />
        </Button>
      </div>
    </div>
  );
}
