// The fixed list of permissions the company screens check (spec 0.7.1, 2.2).
// Store switches live in switches.ts and are untouched. Company roles are fixed
// bundles in code (company-roles.ts), so the app checks these and never a
// role's name. People see "permissions", as in the role editor.

export const COMPANY_SWITCHES = [
  "company.settings",
  "company.structure",
  "company.people",
  "company.roles",
  "company.catalog",
  "company.assign",
  "company.stock",
] as const;

export type CompanySwitch = (typeof COMPANY_SWITCHES)[number];

/** `label` names the permission; `can` finishes "This role can ..." (a verb first, no full stop). */
export const COMPANY_SWITCH_TEXT: Record<CompanySwitch, { label: string; can: string }> = {
  "company.settings": {
    label: "Company settings",
    can: "Rename the company",
  },
  "company.structure": {
    label: "Company structure",
    can: "Add, rename and delete regions and volume groups, set climates, add a store to the company and move a store to another region",
  },
  "company.people": {
    label: "Company people",
    can: "Invite people into company roles ranked below this one, change a regional manager's region and remove company roles ranked below this one",
  },
  "company.roles": {
    label: "Company-wide roles",
    can: "Add, change and delete roles every store of the company shares",
  },
  "company.catalog": {
    label: "Edit the catalog",
    can: "Add, change and delete products, categories and images for every store",
  },
  "company.assign": {
    label: "Assign products",
    can: "Choose which stores carry each product",
  },
  "company.stock": {
    label: "Send stock",
    can: "Send stock to stores and see every store's stock, sales and weekly logs",
  },
};

export function isCompanySwitch(value: unknown): value is CompanySwitch {
  return typeof value === "string" && (COMPANY_SWITCHES as readonly string[]).includes(value);
}

/**
 * Turns what a caller holds into a safe set, in list order. Anything not on
 * the list is ignored, and nothing is added: unlike `view` for a store, no
 * company switch is always present.
 */
export function cleanCompanySwitches(stored: unknown): Set<CompanySwitch> {
  const found = new Set<unknown>(Array.isArray(stored) ? stored : []);
  return new Set(COMPANY_SWITCHES.filter((s) => found.has(s)));
}

/** A regional manager's `company.assign` stops at their region (0.7.3 spec 3). */
export const ASSIGN_IN_REGION_CAN = "Choose which stores in your region carry each product";

/** A regional manager's `company.stock` stops at their region (0.7.4 spec 6). */
export const STOCK_IN_REGION_CAN = "Send stock to stores in your region and see their stock";

/** The summary lines for a set of company switches, in list order; `regional` words `company.assign` and `company.stock` for a region. */
export function companySummaryLines(switches: Iterable<CompanySwitch>, regional = false): string[] {
  const held = new Set(switches);
  const regionWords: Partial<Record<CompanySwitch, string>> = { "company.assign": ASSIGN_IN_REGION_CAN, "company.stock": STOCK_IN_REGION_CAN };
  return COMPANY_SWITCHES.filter((s) => held.has(s)).map((s) => (regional && regionWords[s]) || COMPANY_SWITCH_TEXT[s].can);
}
