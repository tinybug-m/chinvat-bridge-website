import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Root-owned crash-reporter artifact from local sandbox testing (Chromium/crashpad);
    // unreadable by this project's user and unrelated to source code.
    ".sentry-native/**",
    // Not part of the app: a design prototype and archived docs.
    "prototypes/**",
    "docs/archive/**",
    // Claude Code's local state, including agent worktrees (whole copies of the repo).
    ".claude/**",
  ]),
]);

export default eslintConfig;
