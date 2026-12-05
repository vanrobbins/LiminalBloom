// The schedule app sends the same security headers as Liminal Bloom (0.8.4c S1) and the browser reports no CSP violation.

import { expect, test } from "@playwright/test";

import { expectSecurityHeaders, watchCsp } from "../../../e2e/security-headers";

test("the schedule app root sends the security headers and no CSP violation", async ({ page }) => {
  const violations = watchCsp(page);
  const res = await page.goto("/");
  expectSecurityHeaders(res!.headers());
  await page.waitForLoadState("networkidle");
  expect(violations).toEqual([]);
});
