// The sign-up screen's terms box (0.8.10.5): every UI sign-up ticks it just before "Create account".

import type { Page } from "@playwright/test";

export async function agreeToTerms(page: Page) {
  await page.getByRole("checkbox", { name: /16 or older/ }).check();
}
