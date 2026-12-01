// Styles in a company (0.7.4, V3; spec §12.3, §12.6): a store's Whole catalog shows a colorway it does not carry as a
// hollow dot, with Carry on the selected one and "Carry all N colorways" for the style; /company/catalog groups the same
// colorways under one card, "N colorways" on it and "Carried in N of M stores" for each colorway.

import { addCompanyCategory, clearCompanies, joinCompanyCatalog } from "./catalog-store";
import { newEmail, newGuest, signUpOwnerWithStore } from "./company-store";
import { expect, hydrated, test } from "./fixtures";
import { addCompanyStyle, carriedColors, carryColorway } from "./styles-store";

test.use({ storageState: { cookies: [], origins: [] } });
test.describe.configure({ mode: "serial" });

const suffix = Math.random().toString(36).slice(2, 8);
const company = `Styles Co ${suffix}`;
const store = `Styles Store ${suffix}`;
const NAME = `E2E Linen Pant ${suffix}`;

let owner: Awaited<ReturnType<typeof newGuest>>;

test.beforeAll(async ({ browser }, testInfo) => {
  test.setTimeout(240_000);
  owner = await newGuest(browser, testInfo);
  await signUpOwnerWithStore(owner.page, newEmail(), store, company);
  await joinCompanyCatalog(store, company);
  const categoryId = await addCompanyCategory(company, "Pants");
  await addCompanyStyle(company, { name: NAME, categoryId, colors: ["Navy", "Olive", "Tan"], carriedBy: store });
});
test.afterAll(async () => {
  await owner?.context.close();
  await clearCompanies();
});

const list = () => owner.page.getByRole("main").getByRole("list").first();
const card = () => list().getByRole("button", { name: new RegExp(`^${NAME}`) });
const dots = () => owner.page.getByRole("main").getByRole("group", { name: `Colorways of ${NAME}` }).first();

test("Whole catalog shows an uncarried colorway as a hollow dot, and Carry on the card carries it", async () => {
  const page = owner.page;
  await page.goto(`/products?q=${encodeURIComponent(NAME)}&catalog=whole`);
  await hydrated(page);
  await expect(card()).toHaveCount(1);
  await expect(dots().getByRole("button")).toHaveCount(3);
  await expect(dots().getByRole("button", { name: "Navy" })).not.toHaveAttribute("data-hollow");
  await expect(dots().getByRole("button", { name: "Olive" })).toHaveAttribute("data-hollow", "true");
  await dots().getByRole("button", { name: "Olive" }).click();
  await expect(card()).toContainText("Not carried here");
  await expect(card()).not.toContainText("In stock");
  await page.getByRole("button", { name: `Carry ${NAME}` }).click();
  await expect(dots().getByRole("button", { name: "Olive" })).not.toHaveAttribute("data-hollow");
  await expect(card()).not.toContainText("Not carried here");
  expect(await carriedColors(store, NAME)).toEqual(["Navy", "Olive"]);
});

test("the sheet's Carry all carries the rest of the style", async () => {
  const page = owner.page;
  await page.goto(`/products?q=${encodeURIComponent(NAME)}&catalog=whole`);
  await hydrated(page);
  await dots().getByRole("button", { name: "Tan" }).click();
  await card().click();
  await page.getByRole("button", { name: "Carry all 3 colorways" }).click();
  // The sheet is a dialog on a phone, which hides the list behind it: its own dots are the last group.
  await expect(page.getByRole("group", { name: `Colorways of ${NAME}` }).last().getByRole("button", { name: "Tan" })).not.toHaveAttribute("data-hollow");
  expect(await carriedColors(store, NAME)).toEqual(["Navy", "Olive", "Tan"]);
});

test("/company/catalog groups the colorways: N colorways, and carried in N of M stores for each", async () => {
  const page = owner.page;
  // Its own state, not the earlier tests': run alone, only Navy is carried.
  await carryColorway(store, NAME, "Tan");
  await page.goto(`/company/catalog?q=${encodeURIComponent(NAME)}`);
  await hydrated(page);
  await expect(card()).toHaveCount(1);
  await expect(card()).toContainText("3 colorways");
  await expect(card()).toContainText("Carried in 1 of 1 store");
  await dots().getByRole("button", { name: "Tan" }).click();
  await expect(card()).toContainText("Carried in 1 of 1 store");
  await card().click();
  await expect(page.getByRole("button", { name: "Assign all 3 colorways" })).toBeVisible();
});
