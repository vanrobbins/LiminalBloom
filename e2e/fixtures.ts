// Every test fails on a console error or an uncaught exception, which is
// how React reports hydration mismatches. A test that expects one (a 401
// from a wrong password) matches it with `allowedConsoleError`.
//
// One pattern rather than a list: Playwright reads an array passed to
// test.use() as a [value, options] pair.

import { test as base, expect, type BrowserContext, type Page, type TestInfo } from "@playwright/test";

import type { BuiltinRoleKey } from "../lib/access/roles";

import { backToHomeStore } from "./map-store";
import { authFileFor, ipFor, roleAuthFile } from "./test-account";

/** Starts every page of a context with the builder's products panel put away (the context fixture below; also for a spec's own contexts). */
export async function putLibraryAway(context: BrowserContext) {
  await context.addInitScript(() => {
    try {
      localStorage.setItem("lb.builder.library", "hidden");
    } catch {
      // No storage: the panel stays at its default.
    }
  });
}

export const test = base.extend<{
  /** Signs in as the person with this built-in role in the shared role store, not as the worker's own account. */
  asRole: BuiltinRoleKey | undefined;
  allowedConsoleError: RegExp | undefined;
  consoleErrors: string[];
  homeStoreAfterFailure: void;
}>({
  // Each worker signs in as its own account (test-account.ts), unless a spec asks to be a role.
  asRole: [undefined, { option: true }],
  storageState: async ({ asRole }, provide, testInfo) => provide(asRole ? roleAuthFile(asRole) : authFileFor(testInfo.parallelIndex)),
  extraHTTPHeaders: async ({}, provide, testInfo) => provide({ "x-forwarded-for": ipFor(testInfo.parallelIndex) }),
  allowedConsoleError: [undefined, { option: true }],
  // 0.7.8: on a desktop the builder shows a products panel by default, and + / A focus its search instead of opening the Add
  // dialog. Specs written around the dialog keep it by starting with the panel put away; builder-desktop.spec.ts shows it again.
  context: async ({ context }, provide) => {
    await putLibraryAway(context);
    await provide(context);
  },
  // A test that fails halfway through a store switch must not strand the next
  // ones in the wrong store (11-04). Costs nothing when a test passes.
  homeStoreAfterFailure: [
    async ({}, use, testInfo) => {
      await use();
      if (testInfo.status !== testInfo.expectedStatus) await backToHomeStore().catch(() => {}); // Database down: the test has already said so.
    },
    { auto: true },
  ],
  consoleErrors: [
    async ({ page, allowedConsoleError }, use) => {
      const errors: string[] = [];
      const record = (text: string) => {
        if (!allowedConsoleError?.test(text)) {
          errors.push(text);
        }
      };

      page.on("console", (message) => {
        if (message.type() === "error") {
          record(message.text());
        }
      });
      page.on("pageerror", (error) => record(error.message));

      await use(errors);

      expect(errors, "console errors").toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };

export type Size = "phone" | "tablet" | "desktop";

/** The screen size a project runs at, from its name ("phone-dark"). */
export function sizeOf(testInfo: TestInfo): Size {
  const size = testInfo.project.name.split("-")[0];
  // The setup project has no size of its own: Playwright's desktop default.
  return size === "phone" || size === "tablet" ? size : "desktop";
}

/** The current store's name in whichever shell form is showing (plain text; on a phone, only for people in two or more stores). */
export function currentStore(page: Page) {
  return page.locator("[data-store-current]").filter({ visible: true });
}

/** Opens the account menu and its "Switch store" step (a submenu, or on a phone the sheet's second step). */
export async function openStoreChoices(page: Page) {
  await userMenuButton(page).click();
  await page.locator("[data-store-switch]").filter({ visible: true }).click();
}

/** A store in the open account menu: the phone's sheet or the dropdown. */
export function storeChoice(page: Page, name: string) {
  return page.locator(`[data-store-name="${name}"]`).filter({ visible: true });
}

/**
 * Everything in the element has hydrated: React attaches its props to every
 * node it hydrates. A menu or sheet opened earlier sets aria-hidden on
 * streamed-in page content that has not hydrated yet, which React reports as a
 * hydration mismatch. Streaming's own template and script nodes never hydrate.
 */
export async function hydrated(page: Page, selector = "main") {
  await page.waitForFunction((s) => {
    const root = document.querySelector(s);
    if (root === null) return false;
    const isHydrated = (element: Element) => Object.keys(element).some((key) => key.startsWith("__reactProps"));
    return [root, ...root.querySelectorAll(":not(template, script)")].every(isHydrated);
  }, selector);
}

/** Switch stores through the shell and wait until the page shows the new one. */
export async function switchStore(page: Page, name: string) {
  await hydrated(page);
  await openStoreChoices(page);
  await storeChoice(page, name).click();
  await expect(currentStore(page)).toHaveAttribute("data-store-current", name);
}

/** The account button in whichever shell form is showing. */
export function userMenuButton(page: Page) {
  return page.locator("[data-user-menu]").filter({ visible: true });
}

/** The two gold tokens as computed colors, in the theme on screen. */
export async function goldColors(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const probe = document.createElement("span");
    document.body.append(probe);
    const colors = ["var(--brand)", "var(--brand-strong)"].map((value) => {
      probe.style.color = value;
      return getComputedStyle(probe).color;
    });
    probe.remove();
    return colors;
  });
}
