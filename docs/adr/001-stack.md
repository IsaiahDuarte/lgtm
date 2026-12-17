# ADR 001: Stack, Build Targets, and Lint-Enforced Boundaries

- **Status:** Accepted
- **Date:** 2026-12-16
- **References:** `docs/engineering.md` §1, §2, §4, §11, §12

## Context

LGTM is a mobile-first incremental game shipped to two targets from one codebase:

1. **Web / PWA** (`lgtm.onlyadmins.net`, NAS) — offline-capable with a service worker.
2. **Android** (Capacitor wrapper, Google Play) — assets are already local so a service worker is unnecessary and native bridges apply.

Lessons from Rico's Haul showed that:

- Runtime frameworks and Workbox/PWA plugins add opaque build behavior and large dependency trees.
- String-replacing `index.html` per build target is brittle.
- Architectural boundaries erode quickly unless enforced automatically by lint and type checks.

## Decision

1. **Zero runtime dependencies.** Everything shipped in `dist/` is first-party TypeScript compiled to modern ESM.
2. **Vite as a dev-only bundler (`base: "./"`, `build.manifest: true`).** The app uses no Vite-only runtime features beyond `import.meta.env`, so Vite remains replaceable by a small esbuild script if ever needed.
3. **One source, two targets via Vite mode.** `npm run build` targets `"web"` (default) and `npm run build:android` passes `--mode android`. Exactly one file — `src/platform/target.ts` — is permitted by ESLint to read `import.meta.env` (`MODE` and `PROD`), exporting `APP_TARGET` and `SHOULD_REGISTER_SW`.
4. **Build-time CSP injection (`tools/csp-plugin.ts`).** A `transformIndexHtml` plugin with `apply: "build"` injects the strict `Content-Security-Policy` `<meta>` tag into production `dist/index.html` so Vite HMR `<style>` injection works cleanly during `npm run dev` while production builds enforce the exact strict CSP.
5. **No `vite-plugin-pwa`.** `sw.js` is a small hand-written service worker template (scoped to `lgtm-*` cache cleanup and `./index.html` offline navigation fallback with `{ ignoreSearch: true }`). A build-only Vite plugin (`tools/sw-manifest-plugin.ts`, `apply: "build"`) reads Vite's `.vite/manifest.json`, hashes the actual file bytes of every precached asset in `dist/` (so unhashed files like `index.html`, `manifest.webmanifest`, and icons bust the cache), validates placeholders, and emits `dist/sw.js` for web builds while omitting it on Android builds.
6. **Strict compiler + lint-enforced architecture.**
   - `tsconfig.json` enables all §4 flags (`strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noImplicitOverride`, `noFallthroughCasesInSwitch`, `noPropertyAccessFromIndexSignature`, `verbatimModuleSyntax`).
   - `tsconfig.core.json` compiles `src/core/` with `lib: ["ES2023"]` and no DOM types.
   - `eslint.config.js` enables `strictTypeChecked`, `stylisticTypeChecked`, `importX.flatConfigs.typescript`, `@typescript-eslint/switch-exhaustiveness-check`, `import-x/no-cycle`, `import-x/no-restricted-paths` (anchored to `basePath: import.meta.dirname` so lint works identically from vault root or `lgtm/`), `import-x/no-default-export`, `import.meta.env` restriction outside `src/platform/target.ts`, zero `any`/`!`/`as`/`enum`/`TODO`, nesting depth ≤ 3, and `--max-warnings 0`.
   - The single narrow `as` exception lives in `src/core/units.ts` for branded numeric unit constructors (and future validated boundary parsers).
7. **Node pinning & CI layout.**
   - `.nvmrc` pins Node `22.23.5` to match the local development toolchain; `engines` constrains `>=22.0.0 <23.0.0` and can be upgraded cleanly to Node 24 LTS when the local toolchain moves.
   - `lgtm/.github/workflows/ci.yml` lives inside `lgtm/` so it activates automatically once `lgtm/` is mirrored as the root of its public GitHub repository (running on every `push` and `pull_request`, including secret scanning via `tools/check-secrets.ts`, `npm audit`, `npm run check`, web + Android builds, CSP verification, bundle budget checks, and Playwright E2E).

### DevDependency Rationale

Every package in `devDependencies` earns its place directly from `engineering.md`:

| Package                                                       | Purpose                                                                                                                                   |
| ------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `typescript`                                                  | Compiler and strict typechecking (`tsc --noEmit`)                                                                                         |
| `@types/node`                                                 | Node built-in types for `tools/*.ts` and Vite/Playwright configs                                                                          |
| `vite`                                                        | Local dev server, HMR, hashed static builds, build manifest                                                                               |
| `vitest`                                                      | Fast unit, content, tooling, and migration test runner sharing Vite config                                                                |
| `@vitest/coverage-v8`                                         | Enforces ≥ 90% line/branch coverage on `src/core/`                                                                                        |
| `fast-check`                                                  | Property-based tests for determinism, serializability, and math invariants                                                                |
| `@playwright/test`                                            | Real-browser E2E smoke tests and mobile viewport layout matrix                                                                            |
| `eslint`, `@eslint/js`, `typescript-eslint`                   | Type-aware static analysis with strict rules                                                                                              |
| `eslint-plugin-import-x`, `eslint-import-resolver-typescript` | Enforces module boundary rules, no circular imports, and no default exports                                                               |
| `prettier`, `eslint-config-prettier`                          | Single consistent code format without lint conflicts                                                                                      |
| `tsx`                                                         | Executes TypeScript CLI tools (`tools/balance-sim.ts`, `check-content.ts`, `check-targets.ts`, `check-bundle-budget.ts`, `check-secrets`) |

## Consequences

- **Positive:** Shipped JS starts under ~2 KB gzip against a 150 KB budget; every architectural boundary and cycle check is verified by automated ESLint tests (`tools/eslint-rules.test.ts`); dev HMR works without weakening production CSP; cache busting reflects real file bytes.
- **Trade-off:** Developers must write explicit type guards at external boundaries instead of `as` casts, and keep files ≤ 300 lines and functions ≤ 40 lines to pass `--max-warnings 0`.
