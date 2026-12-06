// Making a standalone store a company, through the screens (0.8.10 spec §8): the Store Manager asks from /store, an admin approves, and the
// store is the new company's first store with its custom role company-wide, its products the company catalog and a second member's role
// unchanged. A refusal reads as words. Disposable accounts; the admin is the shared one in a browser of its own.

import type { Page } from "@playwright/test";

import { adminContext } from "./admin-account";
import { clearActionData, REASON } from "./admin-actions-store";
import { clearAccounts, signInOnScreen } from "./account-store";
import { clearCompanies, newEmail, newGuest, signUpOwnerWithStore, signUpPlain } from "./company-store";
import { expect, hydrated, test } from "./fixtures";
import { addCustomRole, addProduct, catalogOwner, clearLifecycle, joinWithRole, lifeName, roleOf, storeIdByName } from "./lifecycle-store";
import { signUpWithStore } from "./account-store";
import { relaxTwoFactor } from "./relax-two-factor";
import { sql } from "./map-store";

test.use({ storageState: { cookies: [], origins: [] } });
test.setTimeout(180_000);

test.afterEach(async () => {
  await clearLifecycle();
  await clearCompanies();
  await clearAccounts();
  await clearActionData();
});

/** The admin opens the waiting request and approves it with a reason. */
async function approve(admin: Page, name: string) {
  await admin.goto("/admin/requests");
  await hydrated(admin);
  await admin.getByRole("link", { name: new RegExp(name) }).click();
  await expect(admin.getByRole("heading", { level: 1, name })).toBeVisible();
  await expect(admin.getByText("Upgrade", { exact: true })).toBeVisible();
  await hydrated(admin);
  await admin.getByRole("button", { name: "Approve", exact: true }).click();
  const dialog = admin.getByRole("dialog");
  await dialog.getByLabel("Reason").fill(`${REASON} approve ${name}`);
  await dialog.getByRole("button", { name: "Approve", exact: true }).click();
  await expect(dialog).toHaveCount(0);
}

test("a Store Manager asks, an admin approves, and the store is the company's first with everything it had", async ({ page, browser }, testInfo) => {
  const owner = newEmail();
  const second = newEmail();
  const store = lifeName("up");
  const company = `E2E Life Co ${store.slice(-6)}`;
  await signUpWithStore(page, owner, store);
  await addCustomRole(store);
  const productName = `Life Pant ${store.slice(-6)}`;
  await addProduct(store, productName);
  const before = await catalogOwner(store);
  expect(before.storeId).not.toBeNull();

  // A second person with the custom role, who can sign in.
  const guest = await newGuest(browser, testInfo);
  await signUpPlain(guest.page, second, "Second Person");
  await joinWithRole(second, store, "Floor Lead");
  await relaxTwoFactor([second]);

  // The request: from the Store page, with the store's name as the company's.
  await page.goto("/store");
  await hydrated(page);
  await page.getByRole("link", { name: "Make this store a company" }).click();
  await expect(page.getByRole("heading", { level: 1, name: `Make ${store} a company` })).toBeVisible();
  await expect(page.getByLabel("Company name")).toHaveValue(store);
  await expect(page.getByText("You'll be the company owner, which needs two-step sign-in.")).toBeVisible();
  await page.getByLabel("Company name").fill(company);
  await page.getByRole("button", { name: "Send request" }).click();
  await expect(page.getByText(`Your request for ${company} is waiting for Liminal Bloom.`)).toBeVisible();

  const { page: admin } = await adminContext(browser, testInfo);
  try {
    await approve(admin, company);
  } finally {
    await admin.context().close();
  }

  // Every company role asks for two-step sign-in; the e2e account is flagged as company-request.spec does.
  await sql()`update "user" set two_factor_enabled = true where email = ${owner}`;
  await page.goto("/company");
  await expect(page.getByRole("heading", { level: 1, name: company })).toBeVisible();
  await expect(page.getByRole("region", { name: "Stores" }).getByText(store)).toBeVisible();
  await page.goto("/company/roles");
  await expect(page.getByText("Floor Lead").first()).toBeVisible();
  await page.goto("/company/catalog");
  await expect(page.getByText(productName).first()).toBeVisible();

  // The catalog row moved in place: the same catalog, the company's now.
  const after = await catalogOwner(store);
  expect(after).toEqual({ catalogId: before.catalogId, companyId: expect.any(String), storeId: null });
  expect(await storeIdByName(store)).not.toBeNull();

  // The second person keeps the role and opens the store.
  expect(await roleOf(second, store)).toBe("Floor Lead");
  await signInOnScreen(guest.page, second, "correct-horse-battery");
  await guest.page.goto("/store");
  await expect(guest.page.getByRole("heading", { level: 1, name: "Store" })).toBeVisible();
  await expect(guest.page.getByRole("region", { name: /Delete store/ })).toHaveCount(0);
  await expect(guest.page.getByText("Floor Lead").first()).toBeVisible();
  await guest.context.close();
});

test("a store with a person from another company is refused, in words", async ({ page, browser }, testInfo) => {
  const owner = newEmail();
  const other = newEmail();
  const store = lifeName("up-else");
  await signUpWithStore(page, owner, store);
  const guest = await newGuest(browser, testInfo);
  await signUpPlain(guest.page, other, "Sam Lee");
  await joinWithRole(other, store, "Sales Associate");
  // Sam is in another company: a member of one of its stores.
  const elsewhere = await newGuest(browser, testInfo);
  const boss = newEmail();
  const theirs = lifeName("up-theirs");
  await signUpOwnerWithStore(elsewhere.page, boss, theirs, `E2E Life Other ${theirs.slice(-6)}`);
  await sql()`insert into member (id, organization_id, user_id, role, created_at, role_id)
    select gen_random_uuid()::text, o.id, u.id, 'member', now(), (select id from role_definitions where store_id = o.id and builtin = 'sales_associate')
    from organization o, "user" u where o.name = ${theirs} and u.email = ${other}`;

  await page.goto(`/request-company?store=${await storeIdByName(store)}`);
  await expect(page.getByText("1 person in this store belongs to another company: Sam Lee. Remove them first.")).toBeVisible();
  await expect(page.getByLabel("Company name")).toHaveCount(0);
  await guest.context.close();
  await elsewhere.context.close();
});
