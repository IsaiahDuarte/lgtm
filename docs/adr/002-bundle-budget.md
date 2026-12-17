# ADR 002: Raise Shipped JS Bundle Budget from 150 KB to 220 KB Gzip

- **Status:** Accepted
- **Date:** 2026-12-17
- **References:** `docs/engineering.md` §9, `tools/check-bundle-budget.ts`, ADR 001

## Context

LGTM's initial `150 KB` gzip JavaScript bundle budget (`tools/check-bundle-budget.ts`) was set in Phase 0 when the bundle held ~2 KB of scaffold code. After completing the full 3-act V1 content tables (60+ tickets, 6 models, 54 upgrades, 120+ hunk templates, 200+ Squawk lines, 30 achievements, and boss/ending UI), shipped client JS reached **148.87 KB gzip** — leaving only **1.13 KB** of headroom.

V2 introduces several user-facing features directly requested for launch quality:

1. **Desktop 3-pane workbench & Active PR progress header** (including LLM prompt/spinner flavor).
2. **Career modal (Trophies, Local Stats/PBs, Run History) and Opt-in Global Leaderboard** (`lgtm-api.onlyadmins.net` adapter + sync).
3. **Expanded Squawk dialogue pools** across Acts 2–3 and unified unread-first stream UX.
4. **Guided onboarding & token visibility feedback** (floating spend pops, AI Review token affordance).

Trimming existing authored code templates or narrative dialogue to squeeze under 150 KB would degrade game content, while adding runtime code-splitting overhead for a single-page offline PWA adds complexity without improving cached startup.

## Decision

Raise `MAX_JS_GZIP_BYTES` in `tools/check-bundle-budget.ts` from **150 KB** (`153,600 B`) to **220 KB** (`225,280 B`) gzip (user-approved for V2 expansion), and update `docs/engineering.md` §9 accordingly.

## Consequences

- **Positive:** Gives ~70 KB gzip of deliberate headroom for V2 workbench, Career/Leaderboard, Squawk pools, and onboarding while preserving zero runtime dependencies and a single precached offline bundle.
- **Trade-off:** Cold first-load download on slow mobile networks grows modestly (~50–70 KB gzip), still well inside the `< 1 s` interactive target on mid-range phones once parsed and cached by `sw.js`.
- **Guardrail:** CI (`npm run check:budget`) continues enforcing the hard 220 KB cap on every build so accidental bloat or third-party bundle leaks fail immediately.
