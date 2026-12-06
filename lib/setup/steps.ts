// Store setup, worked out from the store's own data (0.8.9 spec §4.2). Pure and client-safe: `setupProgress` reads facts the
// loader gathered, the viewer's switches and the stored skips, and answers what each step looks like right now. Done is
// never stored; only a skip is.

import { can, type Holder } from "@/lib/access/can";

import { STEPS, WAITING_MAP, WHY, WHY_AI_PLANOGRAM, WHY_COMPANY_PRODUCTS, plural, waitingPlanogram, type StepKey } from "./words";

export type SetupFacts = {
  hasOutline: boolean;
  zoneCount: number;
  fixtureCount: number;
  productCount: number;
  /** Any planogram of the store has a published version. */
  anyPublished: boolean;
  /** The published planograms' count and the first one's name, for the done line. */
  publishedCount: number;
  firstPublishedName: string | null;
  /** The first listed fixture with no published version: where the step goes. */
  firstUnpublished: { id: string; name: string } | null;
  /** The store's members besides the viewer: a company store's creator has no member row, and a store's own creator is not "the team". */
  memberCount: number;
  pendingInvitations: number;
  /** A company store: products are chosen from the company's catalog. */
  isCompanyStore: boolean;
};

/** The store's AI account, or null when AI is off app-wide (the step is then not shown). */
export type SetupAi = { state: "not_connected" | "ready" | "capped"; model: string | null } | null;

/** The AI step's input from `aiStatusFor`: null while AI is off or not asked. */
export const aiOf = (status: { state: "off" | "not_connected" | "ready" | "capped"; model: string | null } | null): SetupAi => (status && status.state !== "off" ? { state: status.state, model: status.model } : null);

export type StepAction= { label: string; href: string };
export type StepState = "done" | "skipped" | "open" | "waiting";

export type SetupStep = {
  key: StepKey;
  title: string;
  optional: boolean;
  state: StepState;
  why: string;
  /** Done line ("8 fixtures"), or the waiting line when `state` is "waiting". */
  detail: string | null;
  actions: StepAction[];
  /** Where a done step's "Open" link goes. */
  openHref: string;
  /** The viewer may skip it (their role holds the step's skip switch). */
  canSkip: boolean;
  skippedByName?: string;
};

export type SetupProgress = { steps: SetupStep[]; required: number; done: number; skipped: number; remaining: number; next: StepKey | null };
export type Skip = { step: string; name: string };

const FLAG = "?setup=1";

/** The reads `loadSetup` must run for this viewer; a viewer's steps decide, so a Sales Associate runs none. */
export function setupReads(holder: Holder, aiOn: boolean) {
  const draft = can(holder, "planograms.draft");
  const layout = can(holder, "layout.edit");
  return {
    layout: layout || draft,
    summaries: draft,
    products: can(holder, "products.edit") || draft,
    team: can(holder, "people.manage"),
    // The status feeds the AI step (`ai.connect`) and the planogram step's Auto-Build line (`planograms.draft`).
    ai: aiOn && (can(holder, "ai.connect") || draft),
    /** Any step shows to this viewer, so the stored skips matter; a viewer with no steps runs no skips read. */
    skips: STEPS.some((s) => can(holder, s.switch) && (s.key !== "ai" || aiOn)),
  };
}

function build(key: StepKey, facts: SetupFacts, ai: SetupAi): Pick<SetupStep, "state" | "why" | "detail" | "actions" | "openHref"> & { done: boolean } {
  switch (key) {
    case "map":
      return { done: facts.hasOutline && facts.zoneCount > 0, state: "open", why: WHY.map, detail: plural(facts.zoneCount, "zone"), actions: [{ label: "Draw the map", href: `/layout/edit${FLAG}` }], openHref: "/layout" };
    case "fixtures":
      return { done: facts.fixtureCount > 0, state: facts.hasOutline ? "open" : "waiting", why: WHY.fixtures, detail: facts.hasOutline ? plural(facts.fixtureCount, "fixture") : WAITING_MAP, actions: [{ label: "Add fixtures", href: `/layout/edit${FLAG}` }], openHref: "/layout" };
    case "products":
      return {
        done: facts.productCount > 0,
        state: "open",
        why: facts.isCompanyStore ? WHY_COMPANY_PRODUCTS : WHY.products,
        detail: plural(facts.productCount, "product"),
        actions: facts.isCompanyStore
          ? [{ label: "Choose from the catalog", href: `/products?catalog=whole&setup=1` }]
          : [{ label: "Import a spreadsheet", href: `/products/import${FLAG}` }, { label: "Add one", href: `/products/new${FLAG}` }],
        openHref: "/products",
      };
    case "planogram": {
      const needsFixture = facts.fixtureCount === 0;
      const needsProduct = facts.productCount === 0;
      const waiting = needsFixture || needsProduct;
      const target = facts.firstUnpublished;
      return {
        done: facts.anyPublished,
        state: waiting || !target ? "waiting" : "open",
        why: ai?.state === "ready" ? `${WHY.planogram} ${WHY_AI_PLANOGRAM}` : WHY.planogram,
        detail: waiting ? waitingPlanogram(needsFixture, needsProduct) : facts.publishedCount === 1 && facts.firstPublishedName ? `${facts.firstPublishedName} published` : facts.publishedCount > 1 ? `${facts.publishedCount} planograms published` : "Published",
        actions: !waiting && target ? [{ label: `Open ${target.name}`, href: `/planograms/${target.id}${FLAG}` }] : [],
        openHref: "/planograms",
      };
    }
    case "team": {
      const waitingLine = facts.pendingInvitations > 0 ? ` · ${plural(facts.pendingInvitations, "invitation")} waiting` : "";
      const people = facts.memberCount === 0 ? "Just you" : `You and ${plural(facts.memberCount, "other")}`;
      return { done: facts.memberCount > 0 || facts.pendingInvitations > 0, state: "open", why: WHY.team, detail: `${people}${waitingLine}`, actions: [{ label: "Invite people", href: `/store?invite=1&setup=1` }], openHref: "/store" };
    }
    case "ai":
      return { done: ai?.state === "ready" || ai?.state === "capped", state: "open", why: WHY.ai, detail: ai?.model ? `Connected · ${ai.model}` : "Connected", actions: [{ label: "Connect AI", href: `/store?setup=1#ai` }], openHref: "/store#ai" };
  }
}

export function setupProgress(facts: SetupFacts, holder: Holder, skips: readonly Skip[], ai: SetupAi): SetupProgress {
  const skipBy = new Map(skips.map((s) => [s.step, s.name]));
  const steps: SetupStep[] = [];
  for (const def of STEPS) {
    if (!can(holder, def.switch)) continue;
    if (def.key === "ai" && ai === null) continue;
    const { done, ...rest } = build(def.key, facts, ai);
    // Data wins: a step done elsewhere is done even if someone skipped it.
    const skippedBy = skipBy.get(def.key);
    const state: StepState = done ? "done" : skippedBy !== undefined ? "skipped" : rest.state;
    steps.push({ key: def.key, title: def.title, optional: def.optional, canSkip: can(holder, def.skipSwitch ?? def.switch), ...rest, state, detail: state === "done" || state === "waiting" ? rest.detail : null, ...(state === "skipped" ? { skippedByName: skippedBy } : {}) });
  }
  const required = steps.filter((s) => !s.optional);
  return {
    steps,
    required: required.length,
    done: required.filter((s) => s.state === "done").length,
    skipped: required.filter((s) => s.state === "skipped").length,
    remaining: required.filter((s) => s.state === "open" || s.state === "waiting").length,
    next: required.find((s) => s.state === "open")?.key ?? null,
  };
}

/** "2 of 5 done · 1 skipped". */
export function progressLine(p: Pick<SetupProgress, "required" | "done" | "skipped">): string {
  return `${p.done} of ${p.required} done${p.skipped > 0 ? ` · ${p.skipped} skipped` : ""}`;
}
