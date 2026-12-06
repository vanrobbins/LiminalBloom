// The fixed list of permissions a role can hold (spec 0.7, 4.1). The app checks
// these, never a role's name or id, so roles stay free to be renamed and edited.
// "Switch" is the code's word; people see "permissions". A new feature adds its
// own entry here, and the Record below fails to compile until it has its text.

export const SWITCHES = [
  "view",
  "products.stock",
  "products.sale",
  "planograms.draft",
  "planograms.publish",
  "tasks.manage",
  "schedule.edit",
  "layout.edit",
  "products.edit",
  "people.manage",
  "roles.manage",
  "store.settings",
  "stock.report",
  "ai.connect",
] as const;

export type Switch = (typeof SWITCHES)[number];

/**
 * `label` names the toggle in the role editor. `can` finishes the sentence
 * "This role can ..." in the summary shown before saving, so it starts with a
 * verb and has no full stop.
 */
export const SWITCH_TEXT: Record<Switch, { label: string; can: string }> = {
  view: {
    label: "View the store",
    can: "Search products and see where they are, the store map and published planograms",
  },
  "products.stock": {
    label: "Mark sold out",
    can: "Mark a product sold out, or back in stock",
  },
  "products.sale": {
    label: "Run sales",
    can: "Put a product on sale or take it off sale",
  },
  "planograms.draft": {
    label: "Draft planograms",
    can: "Start a planogram draft or a Quick Adjust, change what is in it, send it for review and discard it",
  },
  "planograms.publish": {
    label: "Publish planograms",
    can: "Publish a planogram or a Quick Adjust, publish or send back drafts waiting for review, revert a Quick Adjust, restore an earlier version and set due dates",
  },
  "tasks.manage": {
    label: "Manage tasks",
    can: "Create tasks, assign them, change or delete them, and complete anyone's",
  },
  "schedule.edit": {
    label: "Build the VM schedule",
    can: "Build and change the VM schedule: days, times, people, blocks and colours, and link tasks to blocks",
  },
  "layout.edit": {
    label: "Edit the map",
    can: "Change the store map",
  },
  "products.edit": {
    label: "Edit products",
    can: "Add, change and delete products, categories and images",
  },
  "people.manage": {
    label: "Manage people",
    can: "Invite people, change people's roles and remove people, for roles ranked below this one",
  },
  "roles.manage": {
    label: "Manage roles",
    can: "Create, change, reorder and delete roles ranked below this one, giving only permissions this role has",
  },
  "store.settings": {
    label: "Store settings",
    can: "Rename the store and change its time zone",
  },
  "stock.report": {
    label: "Weekly stock log",
    can: "Upload the store's weekly stock log: what it has and what it sold",
  },
  "ai.connect": {
    label: "Connect AI",
    can: "Connect the store's AI account, choose its model, set a daily limit per person and see AI usage",
  },
};

export function isSwitch(value: unknown): value is Switch {
  return typeof value === "string" && (SWITCHES as readonly string[]).includes(value);
}

/**
 * Turns what the database holds into a safe set, in list order. A value this
 * version does not know (a later release's permission, a typo, junk) is
 * ignored, never an error, so an old build never locks everyone out. `view` is
 * always present: a role cannot lose it, and a missing or malformed column
 * fails closed to "view only" instead of to nothing at all.
 */
export function cleanSwitches(stored: unknown): Set<Switch> {
  const found = new Set<unknown>(Array.isArray(stored) ? stored : []);
  found.add("view");
  return new Set(SWITCHES.filter((s) => found.has(s)));
}

/** Which catalog a store reads: its own (standalone) or its company's (0.7.3 spec 3). */
export type StoreKind = "standalone" | "company";

/** In a company store `products.edit` only chooses what the store carries and its own images (0.7.3 spec 3). */
export const PRODUCTS_EDIT_COMPANY_CAN = "Choose which catalog products this store carries and set its own product images";

/** What a permission lets someone do, in the words for the store's kind. */
export const canText = (s: Switch, kind: StoreKind = "standalone"): string =>
  s === "products.edit" && kind === "company" ? PRODUCTS_EDIT_COMPANY_CAN : SWITCH_TEXT[s].can;

/** The summary lines for a set of switches, in list order. */
export function summaryLines(switches: Iterable<Switch>, kind: StoreKind = "standalone"): string[] {
  const held = new Set(switches);
  return SWITCHES.filter((s) => held.has(s)).map((s) => canText(s, kind));
}
