// The legal pages (0.8.10.5): a signed-out visitor reaches Privacy, Terms and Security from the landing page's footer and from the
// sign-up form; each shows its draft note and its marked gaps (never invented text); security.txt is served as plain text.
// The fixtures fail a test on any console error, which is how a CSP violation shows.

import { expect, hydrated, test } from "./fixtures";

test.use({ storageState: { cookies: [], origins: [] } });

test("the landing page's footer opens each legal page, with the draft note and the marked gaps", async ({ page }) => {
  for (const [link, heading, fills] of [
    ["Privacy", "Liminal Bloom Privacy Policy", true],
    ["Terms", "Liminal Bloom Terms of Service", true],
    ["Security", "Security", true],
  ] as const) {
    await page.goto("/");
    await page.getByRole("link", { name: link, exact: true }).click();
    await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
    await expect(page.getByRole("note")).toContainText("Draft, under review");
    if (fills) await expect(page.locator("[data-fill]").first()).toBeVisible();
    await expect(page.getByText("[Van:")).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Back to Liminal Bloom" })).toBeVisible();
  }
});

test("the sign-up form's Terms and Privacy Policy links open in a new tab", async ({ page, context }) => {
  await page.goto("/sign-up");
  await hydrated(page);
  for (const [name, path, heading] of [
    ["Terms", "/terms", "Liminal Bloom Terms of Service"],
    ["Privacy Policy", "/privacy", "Liminal Bloom Privacy Policy"],
  ] as const) {
    const [popup] = await Promise.all([context.waitForEvent("page"), page.getByRole("link", { name, exact: true }).first().click()]);
    await popup.waitForLoadState();
    expect(new URL(popup.url()).pathname).toBe(path);
    await expect(popup.getByRole("heading", { level: 1, name: heading })).toBeVisible();
    await popup.close();
  }
});

test("a placeholder shows as a dashed, labelled gap", async ({ page }) => {
  await page.goto("/privacy");
  const fill = page.locator("[data-fill]").first();
  await expect(fill).toContainText("To fill:");
  expect(await fill.evaluate((el) => getComputedStyle(el).borderTopStyle)).toBe("dashed");
});

test("security.txt is plain text with a contact", async ({ request }) => {
  const response = await request.get("/.well-known/security.txt");
  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toMatch(/^text\/plain/);
  const text = await response.text();
  expect(text).toContain("Contact: https://liminalbloom.app/security");
  expect(text).toMatch(/^Expires: /m);
});
