import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import incantlyPlugin from "./tools/eslint-rules/index.mjs";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    plugins: {
      incantly: incantlyPlugin,
    },
    rules: {
      "incantly/no-flag-soup": "warn",
      "incantly/state-table-refuses": "error",
      "incantly/no-confirm-dialog-sync-reset": "error",
      "incantly/no-unsafe-href": "error",
      "incantly/no-unsafe-redirect": "error",
      "incantly/no-raw-html-injection": "error",
      "incantly/no-unscoped-query-key": "error",
      "incantly/no-direct-v1-fetch": "error",
      "incantly/no-raw-colors": "error",
      "incantly/no-ai-credit": "error",
      "react/jsx-key": ["error", { checkFragmentShorthand: true, checkKeyMustBeforeSpread: true }],
      "react/jsx-no-duplicate-props": "error",
      "react-hooks/rules-of-hooks": "error",
      "@next/next/no-html-link-for-pages": "error",
      "@next/next/no-sync-scripts": "error",
      "@next/next/no-head-element": "error",
      "@next/next/no-document-import-in-page": "error",
      "@next/next/no-duplicate-head": "error",
      "@next/next/no-typos": "error",
    },
  },
  // Legacy files outside this branch's scope keep custom rules as warnings until migrated.
  {
    files: [
      "src/components/Footer.tsx",
      "src/components/GetTheApp.tsx",
      "src/components/Hero.tsx",
      "src/components/landing/**",
      "src/components/pricing/PlanAction.tsx",
      "src/components/product/AppProviders.tsx",
      "src/components/product/SessionGate.tsx",
      "src/components/product/SignOutButton.tsx",
      "src/components/product/workspace/BillingControls.tsx",
      "src/components/product/workspace/LibraryView.tsx",
      "src/components/product/workspace/NoteView.tsx",
      "src/components/product/workspace/ShareDialog.tsx",
      "src/components/product/workspace/SpaceViews.tsx",
    ],
    rules: {
      "incantly/no-confirm-dialog-sync-reset": "warn",
      "incantly/no-unsafe-href": "warn",
      "incantly/no-unsafe-redirect": "warn",
      "incantly/no-raw-html-injection": "warn",
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Vendored playground editor: owned upstream, keep behavior identical.
    "src/lib/document-editor/**",
    // Generated from the backend OpenAPI schema (npm run api:types).
    "src/lib/api/schema.d.ts",
    // Build output (Cloudflare): generated, git-ignored, never hand-edited.
    ".open-next/**",
    ".wrangler/**",
    // Agent worktree checkouts: separate environments, excluded from git.
    ".claude/worktrees/**",
    ".muse/**",
  ]),
]);

export default eslintConfig;
