import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import incantlyPlugin from "./tools/eslint-rules/index.mjs";

/**
 * Strict Next.js & React compile-gate config run before `next build`.
 * Any Next.js or React runtime error fails the build immediately.
 */
export default defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    plugins: {
      incantly: incantlyPlugin,
    },
    rules: {
      // Enforce Next.js and React runtime correctness as hard compile errors
      "react/jsx-key": ["error", { checkFragmentShorthand: true, checkKeyMustBeforeSpread: true }],
      "react/jsx-no-duplicate-props": "error",
      "react/no-children-prop": "error",
      "react/no-danger-with-children": "error",
      "react-hooks/rules-of-hooks": "error",
      "@next/next/no-html-link-for-pages": "error",
      "@next/next/no-sync-scripts": "error",
      "@next/next/no-head-element": "error",
      "@next/next/no-document-import-in-page": "error",
      "@next/next/no-before-interactive-script-outside-document": "error",
      "@next/next/no-duplicate-head": "error",
      "@next/next/no-script-component-in-head": "error",
      "@next/next/no-styled-jsx-in-document": "error",
      "@next/next/no-typos": "error",
      "@next/next/no-unwanted-polyfillio": "error",
      // Downgrade legacy React Compiler migration rules to warnings so Next.js errors strictly gate builds
      "react-hooks/set-state-in-effect": "warn",
      "react-hooks/refs": "warn",
      "react-hooks/immutability": "warn",
      "react-hooks/purity": "warn",
      "react-hooks/preserve-manual-memoization": "warn",
    },
  },
  globalIgnores([
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    "src/lib/document-editor/**",
    "src/lib/api/schema.d.ts",
    ".open-next/**",
    ".wrangler/**",
    ".claude/worktrees/**",
    ".muse/**",
  ]),
]);
