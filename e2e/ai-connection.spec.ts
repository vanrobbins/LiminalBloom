// The AI connection on the Store page (0.8.7, spec §8): a bad key says so in words, a good one lists models and saves, the key shows
// only as ••••last4 and is in no page, no reply and no database column in the clear, the model and the daily limit change, the
// Hub shows the week, Remove asks first, and a role without ai.connect sees no card. The provider is the e2e fake fetch
// (E2E=1, AI_ENABLED=1 in the web server's environment): sk-ant-fake-good works, sk-ant-fake-bad is refused.

import type { Page } from "@playwright/test";

import { clearAccounts, newEmail, signUpWithStore } from "./account-store";
import { ownStore, requestCount, seedRequests, storedConnection } from "./ai-store";
import { expect, hydrated, test } from "./fixtures";

const GOOD = "sk-ant-fake-good-e2e-0123456789";
const BAD = "sk-ant-fake-bad-e2e-0123456789";

const card = (page: Page) => page.getByRole("region", { name: "AI connection" });

test.describe("AI connection", () => {
  test.afterEach(async ({ page }) => {
    await page.goto("about:blank");
  });
  test.afterEach(clearAccounts);

  test("a Store Manager connects, changes the model and the limit, sees the week on the Hub, and removes it", async ({ page }) => {
    const email = newEmail();
    await signUpWithStore(page, email, "AI Store");
    const { storeId, userId } = await ownStore(email);
    await page.goto("/store");
    await hydrated(page);

    // After the Encryption key card, before People.
    const headings = await page.locator("main h2").allTextContents();
    expect(headings.indexOf("AI connection")).toBe(headings.indexOf("Encryption key") + 1);
    await expect(card(page)).toHaveAttribute("id", "ai");
    await expect(card(page).getByText("AI is turned off for the app right now.")).toHaveCount(0);

    // A refused key says so in words and offers no Save.
    await card(page).getByLabel("API key").fill(BAD);
    await card(page).getByRole("button", { name: "Test connection" }).click();
    await expect(card(page).getByRole("alert")).toHaveText("Anthropic didn't accept this key. Check it and try again.");
    await expect(card(page).getByRole("button", { name: "Save" })).toHaveCount(0);

    // A good key lists models, Sonnet 5.5 first and chosen, then saves.
    await card(page).getByLabel("API key").fill(GOOD);
    await card(page).getByRole("button", { name: "Test connection" }).click();
    await expect(card(page).getByText("Connected. Pick a model.")).toBeVisible();
    await expect(card(page).getByLabel("Model")).toHaveValue("claude-sonnet-5-5");
    await card(page).getByRole("button", { name: "Save" }).click();
    await expect(card(page)).toContainText("Anthropic · Claude Sonnet 5.5 · key ••••6789");
    await expect(card(page).getByLabel("API key")).toHaveCount(0);

    // Reload keeps it; the key is in no page, no response and no column in the clear.
    await page.reload();
    await hydrated(page);
    await expect(card(page)).toContainText("key ••••6789");
    expect(await page.content()).not.toContain(GOOD);
    expect(await (await page.request.get("/store")).text()).not.toContain(GOOD);
    const stored = await storedConnection(storeId);
    expect(stored).toMatchObject({ keyLast4: "6789", model: "claude-sonnet-5-5", dailyCap: null });
    expect(stored?.sealedKey).toMatch(/^k\d+\./);
    expect(stored?.sealedKey).not.toContain("sk-ant");

    // Change the model: the list loads on demand and a pick saves.
    await card(page).getByRole("button", { name: "Change model" }).click();
    await card(page).getByLabel("Model").selectOption("claude-opus-5-5");
    await expect(card(page)).toContainText("Anthropic · Claude Opus 5.5 · key ••••6789");
    expect((await storedConnection(storeId))?.model).toBe("claude-opus-5-5");

    // The daily limit saves on blur, and a bad one is refused in words.
    const limit = card(page).getByLabel("Daily limit per person");
    await limit.fill("501");
    await limit.blur();
    await expect(card(page).getByText("Use a number from 1 to 500, or leave it blank.")).toBeVisible();
    await limit.fill("25");
    await limit.blur();
    await expect.poll(async () => (await storedConnection(storeId))?.dailyCap).toBe(25);

    // The Hub's week card follows the log.
    await seedRequests(storeId, userId, "Acct Tester", 3);
    await page.goto("/home");
    await hydrated(page);
    const week = page.getByRole("region", { name: "AI this week" });
    await expect(week).toContainText("3 requests this week");
    await expect(week).toContainText("Most: Acct Tester (3)");
    await expect(week.getByRole("link", { name: "AI connection" })).toHaveAttribute("href", "/store#ai");

    // The store page shows the usage; Remove asks first, Cancel is first and focused.
    await page.goto("/store");
    await hydrated(page);
    await expect(card(page).getByRole("heading", { name: "Usage" })).toBeVisible();
    await expect(card(page)).toContainText("This week 3 requests · This month 3 requests");
    await card(page).getByRole("button", { name: "Remove AI connection" }).click();
    const dialog = page.getByRole("dialog", { name: "Remove the AI connection?" });
    await expect(dialog).toContainText("Usage history stays.");
    await expect(dialog.getByRole("button", { name: "Cancel" })).toBeFocused();
    await dialog.getByRole("button", { name: "Cancel" }).click();
    expect(await storedConnection(storeId)).not.toBeNull();
    await card(page).getByRole("button", { name: "Remove AI connection" }).click();
    await dialog.getByRole("button", { name: "Remove" }).click();
    await expect(card(page).getByLabel("API key")).toBeVisible();
    expect(await storedConnection(storeId)).toBeNull();
    expect(await requestCount(storeId)).toBe(3);
    await expect(card(page).getByRole("heading", { name: "Usage" })).toBeVisible();
  });

  test("a busy key is told to wait, in words", async ({ page }) => {
    await signUpWithStore(page, newEmail(), "AI Busy");
    await page.goto("/store");
    await hydrated(page);
    await card(page).getByLabel("API key").fill("sk-ant-fake-busy-e2e-0123456789");
    await card(page).getByRole("button", { name: "Test connection" }).click();
    await expect(card(page).getByRole("alert")).toHaveText("Anthropic is busy for this key. Try again in a minute.");
  });
});

test.describe("an Assistant Manager", () => {
  test.use({ asRole: "assistant_manager" });

  test("has no AI connection card and no Hub week card", async ({ page }) => {
    await page.goto("/store");
    await hydrated(page);
    await expect(page.getByRole("heading", { level: 2, name: "Store details" })).toBeVisible();
    await expect(card(page)).toHaveCount(0);
    await page.goto("/home");
    await hydrated(page);
    await expect(page.getByRole("region", { name: "AI this week" })).toHaveCount(0);
  });
});
