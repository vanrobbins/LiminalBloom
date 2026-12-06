import { expect, test } from "./fixtures";

test.use({ storageState: { cookies: [], origins: [] } });

test("the landing page offers sign-in and sign-up", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/sign-in");
  await expect(page.getByRole("link", { name: "Create an account" })).toHaveAttribute(
    "href",
    "/sign-up",
  );
});

test("the landing page ends with links to Privacy, Terms and Security", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("link", { name: "Privacy", exact: true })).toHaveAttribute("href", "/privacy");
  await expect(page.getByRole("link", { name: "Terms", exact: true })).toHaveAttribute("href", "/terms");
  await expect(page.getByRole("link", { name: "Security", exact: true })).toHaveAttribute("href", "/security");
});
