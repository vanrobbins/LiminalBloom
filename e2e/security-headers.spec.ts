// Security headers on every page (0.8.4c S1/C11): the static set from next.config.ts, the nonce CSP from proxy.ts, and
// Next's Server Action Origin check. A console listener fails the run on any CSP violation the browser reports.

import { expect, test } from "@playwright/test";

import { expectSecurityHeaders, watchCsp } from "./security-headers";

test.use({ storageState: { cookies: [], origins: [] } });

for (const path of ["/", "/sign-in", "/s/not-a-real-token"]) {
  test(`${path} sends the security headers and no CSP violation`, async ({ page }) => {
    const violations = watchCsp(page);
    const res = await page.goto(path);
    expectSecurityHeaders(res!.headers());
    await page.waitForLoadState("networkidle");
    expect(violations).toEqual([]);
  });
}

test("the page's nonce is on Next's scripts", async ({ page }) => {
  const res = await page.goto("/sign-in");
  const nonce = /'nonce-([^']+)'/.exec(res!.headers()["content-security-policy"])![1];
  const html = await res!.text();
  expect(html).toContain(`nonce="${nonce}"`);
});

test("a Server Action POST from another origin is refused", async ({ request }) => {
  const res = await request.post("/sign-in", {
    headers: { Origin: "https://evil.example", "Next-Action": "00".repeat(20), "Content-Type": "text/plain;charset=UTF-8" },
    data: "[]",
    maxRedirects: 0,
  });
  expect(res.status()).toBeGreaterThanOrEqual(400);
  expect(res.headers()["set-cookie"]).toBeUndefined();
});
