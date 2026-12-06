// Real-browser checks (§5.1.6): phone, then tablet, then desktop, each in
// light and dark. These catch what jsdom cannot: sizes, computed colors,
// and gestures.
//
// Runs against a production build and the DEVELOPMENT database. Each worker
// signs in as its own disposable account (e2e/test-account.ts), so workers
// never share data. E2E_REUSE=1 uses a server already on :3000 instead of
// building: it must be `E2E=1 next start`, and it is only as new as its build.

import { defineConfig, devices } from "@playwright/test";
import { config } from "dotenv";

import { E2E_WORKERS } from "./e2e/test-account";

// Both servers inherit the keys in .env.local: the schedule app's `next start` workers do not see what its next.config loads.
config({ path: ".env.local", quiet: true });

const SIZES = [
  { name: "phone", use: { viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true } },
  { name: "tablet", use: { viewport: { width: 820, height: 1180 }, hasTouch: true, isMobile: true } },
  { name: "desktop", use: { viewport: { width: 1280, height: 800 } } },
];

const SCHEDULE_APP_URL = "http://localhost:3001";
// AI_ENABLED: the AI connection is off app-wide until it is "1" (0.8.7); with E2E=1 the provider is the fake fetch (lib/ai/fake-fetch.ts).
const BLANKS = { E2E: "1", AI_ENABLED: "1", RESEND_API_KEY: "", MAIL_FROM: "", TURNSTILE_SITE_KEY: "", TURNSTILE_SECRET_KEY: "", UPSTASH_REDIS_REST_URL: "", UPSTASH_REDIS_REST_TOKEN: "", AUTH_COOKIE_DOMAIN: "" };

const THEMES = ["light", "dark"] as const;

// Behaviour flows run in light at every size; dark runs the specs that check
// colour. Layout, products and shell keep their colour tests in theme.spec.ts. Planograms joined the light-only set once planogram-contrast.spec.ts
// began checking its colours in both themes; builder.spec.ts is behaviour only
// (drag, undo, touch) and joined it; cards.spec.ts checks layout only (columns, name
// widths), no colors. Anchored to whole file names.
const LIGHT_ONLY = /(?:^|[\\/])(layout|products|shell|library|store-map|frame-racks|curved-bays|tooltips|sign-in|sign-out|planograms|builder|builder-desktop|cards|store-time|auth-routes|people|invite|invite-in-app|roles|roles-edit|access-managers|access-staff|account|passkeys|planogram-corner|home|home-roles|store-panel|ai-connection|auto-build|palette|palette-roles|quick-adjust|quick-adjust-compare|quick-adjust-roles|admin|admin-actions|help|admin-two-factor|two-factor|company|company-roles|company-wide-roles|company-request|company-admin|company-people|tooltips-company|live-planogram|review|catalog|styles|styles-company|company-groups|stock|stock-standalone|import|share|price|tasks|tasks-roles|schedule|schedule-roles|my-day|email|setup|store-delete|store-upgrade).spec\.ts$/;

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
  webServer: [
    {
      command: "npm run build && npx next start -p 3000",
      url: "http://localhost:3000",
      reuseExistingServer: process.env.E2E_REUSE === "1",
      timeout: 300_000,
      // Blank every service key so a developer's .env.local cannot change what e2e runs against: mail is the outbox
      // (E2E=1 and no RESEND_API_KEY), the limiter is the in-memory one, no captcha, no shared cookie domain. The schedule
      // app's address is the second server below (0.8.4b), so the Account page and the palette link to it.
      env: { ...BLANKS, SCHEDULE_APP_URL },
    },
    {
      // The personal-schedule app (0.8.4b): same database, secret and outbox as Liminal Bloom; localhost cookies ignore the port,
      // so one sign-in serves both. Liminal Bloom (above) owns sign-in, so the schedule specs need it running too.
      command: "npm run build -w @liminal-bloom/schedule-app && npm run start -w @liminal-bloom/schedule-app",
      url: SCHEDULE_APP_URL,
      reuseExistingServer: process.env.E2E_REUSE === "1",
      timeout: 300_000,
      env: { ...BLANKS, SCHEDULE_APP_URL },
    },
  ],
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
    // The schedule app's own specs (apps/schedule/e2e), light only. They sign up their own accounts, so they need no setup project.
    ...SIZES.map((size) => ({
      name: `schedule-${size.name}`,
      testDir: "apps/schedule/e2e",
      use: { ...devices["Desktop Chrome"], ...size.use, baseURL: SCHEDULE_APP_URL, colorScheme: "light" as const },
    })),
  ],
});
