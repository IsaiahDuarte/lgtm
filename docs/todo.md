# LGTM Task Queue

Ordered implementation queue across Phases 0–3. Every completed item passes `npm run check` with zero warnings.

## Phase 0: Foundation & Core Contract

- [x] **0.1** Pin Node 22 LTS (`.nvmrc`, `package.json` engines), zero runtime dependencies, Vite web + Android targets, hand-written `sw.js` + manifest plugin.
- [x] **0.2** Configure strict TypeScript (`tsconfig.json`, `tsconfig.core.json`), ESLint boundary rules (`eslint.config.js`), Prettier, Vitest ≥ 90% core coverage, Playwright, and CI workflow.
- [x] **0.3** Implement pure core contract (`assert.ts`, `units.ts`, `rng.ts`, `domain-types.ts`, `state.ts`, `commands.ts`, `events.ts`, `step.ts`) with unit and `fast-check` property tests.
- [x] **0.4** Add minimal composition root (`index.html`, `src/platform/target.ts`, `src/main.ts`, `public/manifest.webmanifest`), CLI check stubs (`tools/`), Playwright smoke test, ADR 001, and architecture glossary.

## Phase 1: Pure Core Simulation & Content

- [ ] **1.1** Implement `src/core/formulas.ts` (cost curves, incident hazard, ARR growth, token refill, MTTR tiers) with unit and property tests.
- [ ] **1.2** Author typed Act 1–3 data tables in `src/core/content/` (models, tickets, hunk templates, bug types, upgrades, practices, events, Squawk dialogue, milestones) using `satisfies` and derived ID unions.
- [ ] **1.3** Wire `tools/check-content.ts` to validate unique IDs, reference integrity, probability bounds, bug tell coverage, and unlock reachability.
- [ ] **1.4** Implement core feature modules (`editor/`, `review/`, `pipeline/`, `economy/`, `events/`, `squawk/`, `progression/`) and complete `core/step.ts` transitions + `jobHop()` reset.
- [ ] **1.5** Implement versioned save codec (`parseSave`, migrations `vN -> vN+1`, clamping, validation) with fixture migration tests.

## Phase 2: Human-Speed Balance Sim & Targets

- [ ] **2.1** Author `docs/targets.md` with measurable ranges from `spec-v1.md` §8 (first buy ≤ 5 s, dead time < 10%, Golden Prompts 10–15% of income, Careful vs. YOLO within ±15%).
- [ ] **2.2** Build Careful and YOLO human-speed bots in `tools/balance-sim.ts` with multi-seed summary output and golden snapshot tests.
- [ ] **2.3** Wire `tools/check-targets.ts` to enforce `docs/targets.md` ranges in `npm run check` and record first balance pass in `docs/balance.md`.
- [ ] **2.4** Add playtest log export schema and `tools/compare-playtest.ts` calibration script.

## Phase 3: Imperative Shell, Editor Render, UI & Phone Playtest

- [ ] **3.1** Build `src/platform/` adapters (`storage.ts` 3-slot + import/export, `audio.ts` synthesized clacks/SFX, `haptics.ts`, `clock.ts`).
- [ ] **3.2** Build `src/shell/` fixed-tick 10 Hz loop, offline chunked catch-up, input-to-command dispatch, autosave, and dev-only debug query flags (`?debug=1`, `?speed=N`, `?act=N&seed=S`).
- [ ] **3.3** Build `src/render/` virtualized DOM editor (swipe-to-LGTM, tap-to-review, hold-to-skim), pipeline conveyor, desk strip, and pooled FX canvas (DPR ≤ 2).
- [ ] **3.4** Build `src/ui/` two-row header, flat upgrade lists (Tools / Skills / Practices + Quick-Buy + Buy All), Squawk tab + push banners, incident/Golden Prompt/Flow State views, and one-time tips.
- [ ] **3.5** Run Playwright layout matrix (360×800, 390×844, large text, 700×800, 1280×800, `1.23e21`, `99+`) and Izzy's 10-minute phone playtest.
