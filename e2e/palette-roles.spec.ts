// What the palette offers each built-in role in the shared role store (0.7.0.8 spec section 3.3 table).
// Nothing is saved: each test only opens the palette and reads its Actions. Switch to rows (the theme
// and other stores) are the same for everyone and are left out of the comparison.

import type { Page } from "@playwright/test";

import { expect, test } from "./fixtures";
import { optionLabels, openPalette } from "./palette-page";
import type { BuiltinRoleKey } from "../lib/access/roles";

const GO_TO = ["Hub", "Products", "Layout", "Planograms", "Store", "Account", "Two-step sign-in", "Help", "Products not placed", "Sold out products", "Tasks", "Overdue tasks", "Schedule", "Today's VM schedule", "My Day", "Personal schedules"];
const SETUP = ["Set up the store"]; // any step switch (0.8.9)
const REVIEW = ["Waiting for review"]; // planograms.publish (0.7.5)
const AI = ["AI connection"]; // ai.connect: the Store Manager only (0.8.7)
const MANAGE_PRODUCTS = ["Add product", "Categories", "Import products"];
const NEW_TASK = ["New task"]; // tasks.manage: Store, Assistant and VM Managers (0.8.1)
const STOCK_LOG = ["Weekly stock log"]; // stock.report: Store Manager + Assistant Manager (0.7.4)
const MAP = ["Edit the store map"];
const ROLES = ["Roles and permissions"];
const ALWAYS = ["Create a store"];

const ACTIONS: Record<BuiltinRoleKey, string[]> = {
  store_manager: [...MANAGE_PRODUCTS, ...NEW_TASK, ...STOCK_LOG, ...MAP, ...ROLES, ...ALWAYS],
  assistant_manager: [...MANAGE_PRODUCTS, ...NEW_TASK, ...STOCK_LOG, ...MAP, ...ROLES, ...ALWAYS],
  vm_manager: [...MANAGE_PRODUCTS, ...NEW_TASK, ...MAP, ...ALWAYS],
  vm_worker: ALWAYS,
  sales_associate: ALWAYS,
};

const PUBLISHERS: BuiltinRoleKey[] = ["store_manager", "assistant_manager", "vm_manager"];

async function expectActions(page: Page, key: BuiltinRoleKey) {
  await page.goto("/account");
  await openPalette(page);
  expect(await optionLabels(page, "Go to")).toEqual([...GO_TO, ...(key === "sales_associate" ? [] : SETUP), ...(PUBLISHERS.includes(key) ? REVIEW : []), ...(key === "store_manager" ? AI : [])]);
  const actions = (await optionLabels(page, "Actions")).filter((label) => !label.startsWith("Switch to "));
  expect(actions).toEqual(ACTIONS[key]);
  // The theme row is everyone's.
  await expect(page.getByRole("option", { name: /^Switch to (dark|light) theme$/ })).toHaveCount(1);
}

const ROLE_NAMES: Record<BuiltinRoleKey, string> = {
  store_manager: "Store Manager",
  assistant_manager: "Assistant Manager",
  vm_manager: "Visual Merchandising Manager",
  vm_worker: "Visual Merchandising Worker",
  sales_associate: "Sales Associate",
};

for (const key of Object.keys(ROLE_NAMES) as BuiltinRoleKey[]) {
  test.describe(ROLE_NAMES[key], () => {
    test.use({ asRole: key });
    test("sees the Actions its switches allow", async ({ page }) => {
      await expectActions(page, key);
    });
  });
}

test.describe("Sales Associate", () => {
  test.use({ asRole: "sales_associate" });
  test("finds no Add product, Categories, Import products, Edit the store map or Roles by name", async ({ page }) => {
    await page.goto("/account");
    await openPalette(page);
    for (const word of ["add product", "categories", "import products", "edit the store map", "roles and permissions"]) {
      await page.getByRole("combobox").fill(word);
      await expect(page.getByRole("option", { name: new RegExp(`^${word}`, "i") })).toHaveCount(0);
    }
  });
});
