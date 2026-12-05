import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const PACKAGE_NO_APP = { group: ["@/**"], message: "A package must not import the app through the @/ alias." };
const PACKAGE_NO_OUT = "A package must not import from outside its own folder.";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "apps/*/.next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Agent worktrees (Claude Code) hold whole repo copies with their own builds.
    ".claude/**",
    // The Cloudflare Worker has its own package, types and checks (workers/realtime).
    "workers/**",
  ]),
  // A workspace package never reaches into the app: no `@/` alias, no path out of its own folder
  // (0.8.0 spec §3 and §8). The app imports a package by its name. A file in src/ leaves its package
  // with `../../x`; one a folder deeper needs `../../../x`, so the second block overrides the first.
  {
    files: ["packages/**/*.{ts,tsx}"],
    rules: { "no-restricted-imports": ["error", { patterns: [PACKAGE_NO_APP, { group: ["../../**"], message: PACKAGE_NO_OUT }] }] },
  },
  {
    files: ["packages/*/src/*/**/*.{ts,tsx}"],
    rules: { "no-restricted-imports": ["error", { patterns: [PACKAGE_NO_APP, { group: ["../../../**"], message: PACKAGE_NO_OUT }] }] },
  },
]);

export default eslintConfig;
