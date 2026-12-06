// Auto-Build's sheet (0.8.8 spec §4.2): faces (when there is a choice), the way (Fill open space | Rearrange), the products, guidance and
// Build. A bottom sheet under 768 px, a dialog from there. It keeps what was asked while the page is open (the screen keeps it mounted), so
// Build again after a Discard starts from the last ask. Building shows Stop: a server action cannot be cancelled, so Stop closes the sheet and a
// reply that comes after it is dropped by a request counter, never shown.

"use client";

import { Check } from "lucide-react";
import { useRef, useState } from "react";

import { autoBuildAction } from "@/app/(app)/planograms/auto-build-actions";
import { AiButton } from "@/components/ai/ai-button";
import { PHONE_QUERY, useMediaQuery } from "@/components/store-map/use-media-query";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Textarea } from "@/components/ui/textarea";
import { Tooltip } from "@/components/ui/tooltip";
import { useAnnouncement } from "@/components/ui/use-announcement";
import type { AiStatus } from "@/lib/ai/status";
import { MAX_GUIDANCE, type AutoBuildMode, type Proposal } from "@/lib/planograms/auto-build/types";
import type { PlanogramFace } from "@/lib/planograms/types";

import { AutoBuildProducts, type PickedProduct } from "./auto-build-products";
import type { GridItem } from "./grid-items";

const HINT: Record<AutoBuildMode, string> = { fill: "Keeps what's placed and adds around it.", rearrange: "Clears these faces and lays them out again." };
const COUNTER_FROM = 250;

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  fixtureId: string;
  faces: readonly PlanogramFace[];
  /** The set's faces build as one grid: all picked by default. Otherwise the face on screen. */
  isSet: boolean;
  currentFaceId: string;
  /** What the draft holds, or the latest version when there is none: "Add what's on these faces" reads it. */
  baseItems: readonly GridItem[];
  status: AiStatus;
  onBuilt: (proposal: Proposal, picks: readonly PickedProduct[]) => void;
  /** The draft is waiting for review (a peer sent it): the page reloads read-only. */
  onInReview: () => void;
};

export function AutoBuildSheet({ open, onOpenChange, fixtureId, faces, isSet, currentFaceId, baseItems, status, onBuilt, onInReview }: Props) {
  const isPhone = useMediaQuery(PHONE_QUERY);
  const [faceIds, setFaceIds] = useState<string[]>(() => (isSet ? faces.map((f) => f.faceId) : [currentFaceId]));
  const [mode, setMode] = useState<AutoBuildMode>("fill");
  const [picks, setPicks] = useState<PickedProduct[]>([]);
  const [guidance, setGuidance] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [pickError, setPickError] = useState<string | null>(null);
  const [used, setUsed] = useState<number | null>(null);
  const [announcement, say] = useAnnouncement();
  const request = useRef(0);
  const filledOnce = useRef(false);
  // The default face follows the face on screen each time the sheet opens, until the person has touched the chips.
  const [touchedFaces, setTouchedFaces] = useState(false);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open && !isSet && !touchedFaces) setFaceIds([currentFaceId]);
  }

  const shown: AiStatus = used === null ? status : { ...status, usedToday: used, state: status.state === "ready" && status.dailyCap !== null && used >= status.dailyCap ? "capped" : status.state };

  function onFaces(): PickedProduct[] {
    const wanted = new Set(faceIds);
    const seen = new Map<string, PickedProduct>();
    for (const i of baseItems) if (wanted.has(i.faceId) && !seen.has(i.productId)) seen.set(i.productId, { id: i.productId, name: i.productName, color: i.colorWord, styleNumber: i.styleNumber });
    return [...seen.values()];
  }
  function addFromFaces() {
    const merged = [...picks];
    for (const p of onFaces()) if (!merged.some((m) => m.id === p.id)) merged.push(p);
    if (merged.length > 40) return setPickError("Pick up to 40 products.");
    setPickError(null);
    setPicks(merged);
  }
  function chooseMode(next: AutoBuildMode) {
    setMode(next);
    // Rearranging with nothing picked fills the list with what is on the faces, once; the chips can be removed after.
    if (next === "rearrange" && picks.length === 0 && !filledOnce.current) {
      filledOnce.current = true;
      setPicks(onFaces().slice(0, 40));
    }
  }
  function toggleFace(id: string) {
    setTouchedFaces(true);
    setFaceIds((now) => (now.includes(id) ? (now.length > 1 ? now.filter((f) => f !== id) : now) : [...now, id]));
  }

  async function build() {
    if (picks.length === 0) return setProblem("Pick at least one product.");
    setProblem(null);
    setBusy(true);
    say("Auto-Build is working.");
    const mine = ++request.current;
    try {
      const reply = await autoBuildAction(fixtureId, { faceIds, productIds: picks.map((p) => p.id), mode, guidance });
      if (mine !== request.current) return;
      if ("usedToday" in reply) setUsed(reply.usedToday);
      if (reply.status === "proposal") {
        say(`Auto-Build placed ${reply.proposal.placements.length}. ${reply.proposal.leftOut.length + reply.proposal.unmatched} left out.`);
        onBuilt(reply.proposal, picks);
        onOpenChange(false);
      } else if (reply.status === "in-review") {
        setProblem(reply.message);
        onInReview();
      } else {
        setProblem(reply.message);
      }
    } catch {
      if (mine === request.current) setProblem("Couldn't reach Auto-Build. Check the connection and try again.");
    } finally {
      if (mine === request.current) setBusy(false);
    }
  }

  function stop() {
    request.current += 1;
    setBusy(false);
    onOpenChange(false);
  }

  const body = (
    <div className="flex flex-col gap-4">
      {faces.length > 1 ? (
        <fieldset className="flex flex-col gap-2">
          <legend className="text-sm text-ink">Faces</legend>
          <div className="flex flex-wrap gap-2">
            {faces.map((f) => {
              const on = faceIds.includes(f.faceId);
              return (
                <label key={f.faceId} data-on={on ? "" : undefined} className="inline-flex min-h-11 cursor-pointer items-center gap-1 rounded-lg border border-line-strong bg-surface px-3 text-sm text-ink has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ink data-on:bg-brand data-on:text-on-brand">
                  <input type="checkbox" className="sr-only" checked={on} onChange={() => toggleFace(f.faceId)} />
                  {on ? <Check aria-hidden="true" strokeWidth={2} className="size-4" /> : null}
                  {f.label}
                </label>
              );
            })}
          </div>
        </fieldset>
      ) : null}
      <div className="flex flex-col gap-1">
        <SegmentedControl label="Way to build" options={[{ value: "fill", label: "Fill open space" }, { value: "rearrange", label: "Rearrange" }]} value={mode} onChange={chooseMode} />
        <p className="text-sm text-ink-muted">{HINT[mode]}</p>
      </div>
      <AutoBuildProducts picks={picks} onChange={setPicks} onAddFromFaces={addFromFaces} error={pickError} setError={setPickError} />
      <Textarea
        label="Guidance"
        rows={3}
        maxLength={MAX_GUIDANCE}
        value={guidance}
        onChange={(e) => setGuidance(e.target.value)}
        placeholder="Color block light to dark. Sale items at eye level."
        hint={guidance.length >= COUNTER_FROM ? `${guidance.length} of ${MAX_GUIDANCE}` : "Optional. Up to 300 characters."}
      />
      {problem ? (
        <p role="alert" className="text-sm text-danger">
          {problem}
        </p>
      ) : null}
      {/* Pinned at the bottom of the sheet: Build is always in reach of the thumb. */}
      <div className="sticky bottom-0 z-10 -mx-6 flex flex-col gap-2 bg-raised px-6 pt-2 pb-4 max-md:-mx-4 max-md:px-4">
        {busy ? (
          <div aria-busy="true" className="flex flex-col items-start gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Button disabled loading loadingText="Building…">
                Build
              </Button>
              <Tooltip label="Stop waiting. The request still counts toward today.">
                <Button variant="secondary" onClick={stop}>
                  Stop
                </Button>
              </Tooltip>
            </div>
            <p className="text-sm text-ink-muted">Usually under a minute.</p>
          </div>
        ) : (
          <AiButton status={shown} variant="primary" onClick={() => void build()}>
            Build
          </AiButton>
        )}
      </div>
      <p aria-live="polite" className="sr-only">
        {announcement}
      </p>
    </div>
  );

  if (isPhone) {
    return (
      <BottomSheet open={open} onOpenChange={onOpenChange} title="Auto-Build" tall>
        {body}
      </BottomSheet>
    );
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="Auto-Build">
      {body}
    </Dialog>
  );
}
