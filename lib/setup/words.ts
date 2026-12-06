// The words on the setup page and the Hub card (0.8.9 spec §2). Plain data, client-safe.

import type { Switch } from "@/lib/access/switches";

export type StepKey = "map" | "fixtures" | "products" | "planogram" | "team" | "ai";

/** `skipSwitch`: what skipping asks for when it is more than seeing the step (a skip hides the step from everyone who could do it). */
export type StepDef = { key: StepKey; switch: Switch; skipSwitch?: Switch; optional: boolean; title: string };

/** In list order. A viewer sees a step only when they hold its switch. */
export const STEPS: readonly StepDef[] = [
  { key: "map", switch: "layout.edit", optional: false, title: "Draw the store and its zones" },
  { key: "fixtures", switch: "layout.edit", optional: false, title: "Add fixtures" },
  { key: "products", switch: "products.edit", optional: false, title: "Bring in your products" },
  { key: "planogram", switch: "planograms.draft", skipSwitch: "planograms.publish", optional: false, title: "Publish the first planogram" },
  { key: "team", switch: "people.manage", optional: false, title: "Invite your team" },
  { key: "ai", switch: "ai.connect", optional: true, title: "Connect AI" },
];

export const STEP_KEYS: readonly StepKey[] = STEPS.map((s) => s.key);

export const isStepKey = (value: unknown): value is StepKey => STEP_KEYS.includes(value as StepKey);

export const WHY: Record<StepKey, string> = {
  map: "The map is what search, planograms and tasks point at.",
  fixtures: "Tables, racks and wall bays. Each one gets a planogram.",
  products: "Import the spreadsheet you already keep, or add them one by one.",
  planogram: "Place products on one fixture and publish it, so the team can see it.",
  team: "Invite people by email and give each a role.",
  ai: "Connect the store's AI account to use Auto-Build. Every feature works without it.",
};

export const WHY_COMPANY_PRODUCTS = "Your company's catalog has them. Choose what this store carries.";
export const WHY_AI_PLANOGRAM = "Auto-Build in the builder can fill it for you.";

export const WAITING_MAP = "Draw the map first.";

export const waitingPlanogram = (needsFixture: boolean, needsProduct: boolean): string =>
  needsFixture && needsProduct ? "Needs a fixture and a product first." : needsFixture ? "Needs a fixture first." : "Needs a product first.";

export const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;
