// Real-browser checks (§5.1.6): phone, then tablet, then desktop, each in
// light and dark. These catch what jsdom cannot: sizes, computed colors,
// and gestures.
//
// Runs against a production build and the DEVELOPMENT database. Each worker
// signs in as its own disposable account (e2e/test-account.ts), so workers
// never share data. E2E_REUSE=1 uses a server already on :3000 instead of
// building: it must be `E2E=1 next start`, and it is only as new as its build.

import { defineConfig, devices } from "@playwright/test";

import { E2E_WORKERS } from "./e2e/test-account";

const SIZES = [
  { name: "phone", use: { viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true } },
  { name: "tablet", use: { viewport: { width: 820, height: 1180 }, hasTouch: true, isMobile: true } },
  { name: "desktop", use: { viewport: { width: 1280, height: 800 } } },
];

const THEMES = ["light", "dark"] as const;

// Behaviour flows run in light at every size; dark runs the specs that check
// colour. Layout, products and shell keep their colour tests in theme.spec.ts. Planograms joined the light-only set once planogram-contrast.spec.ts
// began checking its colours in both themes; builder.spec.ts is behaviour only
// (drag, undo, touch) and joined it; cards.spec.ts checks layout only (columns, name
// widths), no colors. Anchored to whole file names.
const LIGHT_ONLY = /(?:^|[\\/])(layout|products|shell|library|store-map|frame-racks|curved-bays|tooltips|sign-in|sign-out|planograms|builder|builder-desktop|cards|store-time|auth-routes|people|invite|invite-in-app|roles|roles-edit|access-managers|access-staff|account|passkeys|planogram-corner|home|home-roles|store-panel|palette|palette-roles|quick-adjust|quick-adjust-compare|quick-adjust-roles|admin|admin-actions|help|admin-two-factor|two-factor|company|company-roles|company-wide-roles|company-request|company-admin|company-people|tooltips-company|live-planogram|review|catalog|styles|styles-company|company-groups|stock|stock-standalone|share|price|tasks|tasks-roles|schedule|schedule-roles|my-day|email).spec\.ts$/;

export default defineConfig({
  testDir: "e2e",
  // Specs only: e2e/*.test.ts files are Vitest unit tests (e.g. totp.test.ts).
  testMatch: /\.spec\.ts$/,
  fullyParallel: false,
  workers: E2E_WORKERS,
  // One real bug must not turn into a run of timeouts (11-04: 75 failures, 30+ min).
  maxFailures: 20,
  reporter: "list",
  use: {
    baseURL: "http://localhost:3000",
    trace: "retain-on-failure",
  },
  webServer: {
    command: "npm run build && npx next start -p 3000",
    url: "http://localhost:3000",
    reuseExistingServer: process.env.E2E_REUSE === "1",
    timeout: 300_000,
    // Blank every service key so a developer's .env.local cannot change what e2e runs against: mail is the outbox
    // (E2E=1 and no RESEND_API_KEY), the limiter is the in-memory one, no captcha, no shared cookie domain, no schedule link.
    env: { E2E: "1", RESEND_API_KEY: "", MAIL_FROM: "", TURNSTILE_SITE_KEY: "", TURNSTILE_SECRET_KEY: "", UPSTASH_REDIS_REST_URL: "", UPSTASH_REDIS_REST_TOKEN: "", AUTH_COOKIE_DOMAIN: "", SCHEDULE_APP_URL: "" },
  },
  projects: [
    { name: "setup", testMatch: /auth\.setup\.ts/ },
    ...SIZES.flatMap((size) =>
      THEMES.map((theme) => ({
        name: `${size.name}-${theme}`,
        dependencies: ["setup"],
        testIgnore: theme === "dark" ? LIGHT_ONLY : undefined,
        use: {
          ...devices["Desktop Chrome"],
          ...size.use,
          // next-themes follows the device setting on a first visit.
          colorScheme: theme,
        },
      })),
    ),
  ],
});
