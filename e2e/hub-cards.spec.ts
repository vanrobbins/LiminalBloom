// The Hub follows the roles editor (0.8.5): turning Put a product on sale on for the Sales Associate adds On sale to
// the line the editor shows for that role and to that role's Hub; turning it off takes both away again. The Store
// Manager edits the roles of the Hub spec's own store (hub-store.ts), so nothing else reads them; it runs in one project
// so two copies never meet in that store. The role's switches are put back after the test, pass or fail.

import { expect, hydrated, test } from "./fixtures";
import { hubStoreId } from "./hub-store";
import { sql } from "./map-store";
import { box, openRoles, reveal, reviewAndSave } from "./roles-page";
import { hubAuthFile, hubIp } from "./test-account";
import { BUILTIN_ROLES } from "../lib/access/roles";

test.use({ storageState: hubAuthFile("store_manager") });

async function restoreSalesAssociate() {
  const sa = BUILTIN_ROLES.find((r) => r.key === "sales_associate")!;
  await sql()`update role_definitions set switches = ${[...sa.switches]}, version = version + 1, updated_at = now() where store_id = ${(await hubStoreId())!} and builtin = 'sales_associate'`;
}

const ONLY = "desktop-light";
test.beforeEach(({}, testInfo) => test.skip(testInfo.project.name !== ONLY, "One project at a time in the Hub store"));
test.afterAll(async ({}, testInfo) => {
  if (testInfo.project.name === ONLY) await restoreSalesAssociate();
});

test("turning on sale on for the Sales Associate adds On sale to the editor's line and to their Hub, and off removes it", async ({ page, browser }) => {
  const associate = await browser.newContext({ viewport: page.viewportSize()!, storageState: hubAuthFile("sales_associate"), extraHTTPHeaders: { "x-forwarded-for": hubIp("sales_associate") } });
  try {
    const hub = await associate.newPage();
    const titles = async () => {
      await hub.goto("/home");
      await expect(hub.getByRole("heading", { level: 1, name: "Hub" })).toBeVisible();
      await expect(hub.getByRole("heading", { level: 2 }).first()).toBeVisible();
      return hub.getByRole("main").getByRole("heading", { level: 2 }).allTextContents();
    };
    const line = () => page.locator("[data-role-fold='Sales Associate'] [data-hub-line], tr[data-role-name='Sales Associate'] [data-hub-line], [data-role-name='Sales Associate'] [data-hub-line]").filter({ visible: true });

    expect(await titles()).toEqual(["Sold out"]);

    await restoreSalesAssociate();
    await openRoles(page);
    await reveal(page, "Sales Associate");
    await expect(line()).toContainText("On the Hub:");
    await expect(line()).not.toContainText("On sale");

    await box(page, "Run sales", "Sales Associate").check();
    // Live, before anything is saved.
    await expect(line()).toContainText("On sale");
    const dialog = await reviewAndSave(page, "Save changes to 1 role?");
    await expect(dialog).toContainText("Hub gains");
    await expect(dialog).toContainText("On sale");
    await dialog.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByText("Saved changes to 1 role").first()).toBeVisible();

    expect(await titles()).toEqual(["Sold out", "On sale"]);
    await expect(hub.getByRole("region", { name: "On sale" }).getByRole("link", { name: "1 product on sale" })).toBeVisible();

    await openRoles(page);
    await reveal(page, "Sales Associate");
    await box(page, "Run sales", "Sales Associate").uncheck();
    await expect(line()).not.toContainText("On sale");
    const second = await reviewAndSave(page, "Save changes to 1 role?");
    await expect(second).toContainText("Hub loses");
    await second.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByText("Saved changes to 1 role").first()).toBeVisible();

    expect(await titles()).toEqual(["Sold out"]);
  } finally {
    await associate.close();
  }
});
