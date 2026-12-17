# LGTM Architecture

Authoritative engineering rules live in [`engineering.md`](engineering.md). Game design lives in [`spec-v1.md`](spec-v1.md). This document defines the folder boundaries, data flow, core contract, and canonical domain vocabulary shared across all phases.

## Unidirectional Data Flow

```text
input ──► Command ──► core.step(state, command) ──► { state, events } ──► render / ui / audio / storage
                            ▲
               fixed tick (dt) + state.rng
```

- **`src/core/` is pure and deterministic.** No DOM, no `window`, no storage, no `Date.now()`, no `Math.random()`.
- **`GameState` is plain JSON-serializable data.** No classes, no functions, no `Map`/`Set`, no cycles. Saving is `JSON.stringify({ version: SAVE_VERSION, savedAt, state })`.
- **`step()` is total.** Invalid or inapplicable commands return the prior state unchanged plus a `CommandRejected` event with a typed reason. Only programmer errors throw (`assertNever`, `invariant`).
- **Randomness is counter-based, stream-isolated, and single-source.** `state.rng` (`seed`, `counter`, `streams`) is the sole RNG source inside `GameState` and `step()` — no separate drifting context copy exists. Subsystems draw via `drawFrom(state.rng, streamName, (rng) => ...)` using the closed `RngStreamName` union so adding rolls in one system never shifts another system's rolls and nested or mismatched stream merges throw immediately.
- **Deterministic entity IDs.** Runtime entity IDs derive from the monotonic `GameState.nextEntitySeq` counter (never RNG or wall-clock time).
- **Gameplay vs. device settings.** `GameState.settings` stores only gameplay-affecting settings (`easyMode`) so saves stay portable. Device and presentation preferences (`keyboardVolume`, `sfxVolume`, `reducedMotion`, `uncensoredChat`, `haptics`) live in `src/platform/storage.ts`. Squawk messages and banners store `lineId` + `vars` so Uncensored chat masking stays purely presentational.

## Folder Boundaries (Lint-Enforced)

| Folder          | Role                                                                                         | Allowed Imports                                                       | Forbidden Imports                                                                   |
| --------------- | -------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| `src/core/`     | Pure simulation, types, units, RNG, formulas, selectors, content                             | `src/core/` only                                                      | `shell/`, `render/`, `ui/`, `platform/`, `main.ts`, DOM globals                     |
| `src/shell/`    | Fixed-tick loop, input-to-command dispatch, event routing, autosave                          | `src/core/`, `src/shell/`, `src/platform/`                            | `render/`, `ui/`, `main.ts`                                                         |
| `src/render/`   | Editor rows, pipeline conveyor, FX canvas, desk scene                                        | `src/core/` (contract types, `selectors/`, `content/`), `src/render/` | `src/core/step.ts`, core sim internals, `ui/`, `platform/`, `shell/`, `main.ts`     |
| `src/ui/`       | Upgrade lists, Squawk chat, dialogs, tutorial tips                                           | `src/core/` (contract types, `selectors/`, `content/`), `src/ui/`     | `src/core/step.ts`, core sim internals, `render/`, `platform/`, `shell/`, `main.ts` |
| `src/platform/` | Thin adapters over browser/Capacitor APIs (`target`, `storage`, `audio`, `haptics`, `clock`) | `src/platform/`, `src/core/`                                          | `shell/`, `render/`, `ui/`, `main.ts`                                               |
| `src/main.ts`   | Composition root wiring core + shell + render + ui + platform                                | Any layer                                                             | —                                                                                   |

Rules are enforced in `eslint.config.js` via `import-x/no-restricted-paths` (anchored to `basePath: import.meta.dirname`) and `import-x/no-cycle`, verified automatically by `tools/eslint-rules.test.ts`, and `tsconfig.core.json` compiles `src/core/` without DOM types.

## Core Contract (`src/core/`)

| Module            | Exports                                                                                                                       | Purpose                                                                     |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| `assert.ts`       | `Result`, `ok`, `err`, `assertNever`, `invariant`                                                                             | Exhaustiveness, programmer-error guards, fallible parse results             |
| `units.ts`        | `Dollars`, `Tokens`, `Xp`, `Lessons`, `Seconds`, `Users`, `Arr`, `Ratio`, `HunkCount` + constructors & ops                    | Prevents mixing currencies or time units at compile time                    |
| `rng.ts`          | `RNG_STREAM_NAMES`, `RngStreamName`, `RngState`, `Rng`, `RngRoll`, `RngStreamDraw`, `createRngState`, `createRng`, `drawFrom` | Deterministic SplitMix32 PRNG with JSON state and guarded named sub-streams |
| `domain-types.ts` | `EditorHunk`, `HunkBug`, `PullRequest`, `LatentBug`, `IncidentState`, `GoldenPromptState`, `JobHopOfferState`                 | Shared core simulation entities and literal unions                          |
| `squawk-types.ts` | `CharacterId`, `SquawkChannelId`, `CharacterStatus`, `SquawkMessage`, `SquawkBanner`, `SquawkDmDecision`, `SquawkState`       | Squawk chat, roster, banner, and DM decision contracts                      |
| `state.ts`        | `SAVE_VERSION`, `DAY_DURATION_SEC`, `GameState`, `createInitialState`                                                         | Root serializable state and Act 1 initial state factory                     |
| `commands.ts`     | `Command`, `SettingPatch`                                                                                                     | Discriminated union of every tick and player action                         |
| `events.ts`       | `DomainEvent`, `CommandRejectionReason`, `IncidentTier`                                                                       | Discriminated union of all domain events emitted by `step()`                |
| `step.ts`         | `StepResult`, `step`                                                                                                          | Single pure transition function reading/updating `state.rng` directly       |

## Content Ownership Split (`src/core/content/`)

All game numbers and authored copy live in `src/core/content/` with zero magic numbers in core logic. Files are split cleanly between **engineering/numeric tables** and **creative content tables** so simulation and writing lanes evolve independently without file collisions:

| File                    | Owner            | Exports                                                                                                                                                       | Responsibility                                                                                    |
| ----------------------- | ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `schemas.ts`            | Core / Eng       | `TicketDef`, `HunkTemplateDef`, `BugTypeDef`, `ModelDef`, `UpgradeDef`, `UpgradeCopyDef`, `MilestoneDef`, `MilestoneCopyDef`, `SquawkLineDef`, `CharacterDef` | Strict readonly entity schemas and effect/trigger/condition/escape unions shared across layers    |
| `tuning-schemas.ts`     | Core / Eng       | `CoreTuningDef`, `EventsTuningDef`, `MttrTierDef`, `LazyCommitRuleDef`                                                                                        | Strict readonly schema contracts for core simulation and event tuning tables                      |
| `models.ts`             | Core / Eng       | `ACT1_MODELS`, `Act1ModelId`, `getAct1Model`                                                                                                                  | AI model stats, token costs, bug rates, and ticket unlock thresholds                              |
| `bugs.ts`               | Core / Eng       | `BUG_TYPES`, `BUG_TYPE_LIST`, `getBugTypeDef`                                                                                                                 | All 10 bug types, CI/review/practice catch matrix, escape outcomes, error codes, triage log lines |
| `upgrades-tools.ts`     | Core / Eng       | `ACT1_TOOL_UPGRADES`, `Act1ToolId`                                                                                                                            | Act 1 Tools purchased with `$` (including `unlock_model` entries)                                 |
| `upgrades-skills.ts`    | Core / Eng       | `ACT1_SKILL_UPGRADES`, `Act1SkillId`                                                                                                                          | Act 1 Junior Skill Tree and Flow State upgrades purchased with `XP`                               |
| `upgrades-practices.ts` | Core / Eng       | `ACT1_PRACTICE_UPGRADES`, `Act1PracticeId`                                                                                                                    | Act 1 Engineering Practices purchased with postmortem `Lessons`                                   |
| `upgrades.ts`           | Core / Eng       | `ACT1_UPGRADES`, `Act1UpgradeId`, `Act1PracticeId`, `getAct1Upgrade`                                                                                          | Combined Act 1 upgrade catalog and typed lookup helper                                            |
| `milestones.ts`         | Core / Eng       | `ACT1_MILESTONES`, `Act1MilestoneId`, `getAct1Milestone`                                                                                                      | Act 1 pacing milestone conditions and starter `$` rewards                                         |
| `events.ts`             | Core / Eng       | `CORE_TUNING`, `EVENTS_TUNING`                                                                                                                                | Economy, commit, review, pipeline, Flow State, Golden Prompt, hazard, and MTTR tuning knobs       |
| `tickets.ts`            | Creative Content | `ACT1_TICKETS`                                                                                                                                                | Named Act 1 Bluefin backlog tickets, tags, commit subjects, and domain interpolation slots        |
| `hunks.ts`              | Creative Content | `ACT1_HUNK_TEMPLATES`                                                                                                                                         | Realistic TypeScript hunk templates, tags, and bug injection variants with Eagle Eye tells        |
| `dialogue.ts`           | Creative Content | `ACT1_SQUAWK_LINES`                                                                                                                                           | State-triggered Squawk channel/DM lines with masked + optional uncensored text, vars, and beats   |
| `copy.ts`               | Creative Content | `ACT1_UPGRADE_COPY`, `ACT1_MILESTONE_COPY`                                                                                                                    | Upgrade names (<= 2 words), `{{effect}}` copy (<= 6 words), flavor lines, and milestone toasts    |
| `characters.ts`         | Creative Content | `CHARACTERS`                                                                                                                                                  | Display names, roles, and default status emojis for Squawk cast members and bots                  |

- **Cycle-free IDs & validation:** `domain-types.ts` keeps `TicketId`, `ModelId`, `UpgradeId`, and `MilestoneId` as semantic `string` aliases so `content/` can import `domain-types.ts` without triggering `import-x/no-cycle`. Content tables export derived literal unions (`Act1ModelId`, `Act1UpgradeId`, `Act1PracticeId`, `Act1MilestoneId`). Structural and §5 validation checks run today in `src/core/content/content.test.ts`, and `tools/check-content.ts` CLI validation wires up in Phase 1B.
- **Model unlock contract:** Models become available in `state.model.availableModelIds` when `ticketsShipped >= model.unlockAfterTickets`. Purchasing the matching `effectKind: "unlock_model"` Tool upgrade via `BuyUpgrade` unlocks and activates the model (`ModelUnlocked` + `ModelSelected`), while `SelectModel` switches freely among `state.model.unlockedModelIds`.
- **Hunk slicing rule (`linesPerHunk`):** When the active model's effective `linesPerHunk` (e.g., Tab-complete starting at `1`, boosted by `lines_per_hunk` upgrades) is smaller than `template.cleanLines.length`, the editor slices a contiguous window of `linesPerHunk` lines that includes `bug.lineIndex` (or starts at index `0` when the hunk is clean).

## Canonical Domain Glossary

Use exactly **one word per concept** across code, types, content, tests, and docs:

| Term                 | Meaning                                                                                                           | Avoid                       |
| -------------------- | ----------------------------------------------------------------------------------------------------------------- | --------------------------- |
| `hunk`               | A single streamed diff block (3–12 lines of TypeScript) judged by swipe (LGTM), tap-review, or skim               | chunk, block, diffCard      |
| `ticket`             | A sprint backlog work item requiring a target `HunkCount` to complete and open a `pullRequest`                    | task, issue, story          |
| `pullRequest` (`pr`) | A card moving through the pipeline stages (`ci` -> `review` -> `merge` -> `deploy`)                               | mr, change, patch           |
| `stage`              | One step on the pipeline conveyor (`ci`, `review`, `merge`, `deploy`)                                             | phase, step, column         |
| `bug`                | A defect injected into a `hunk` (`HunkBug`) or escaped into production (`LatentBug`)                              | glitch, error, defect       |
| `incident`           | A production outage minigame fired by `latentBugs` × `users`, resolved via log triage + `rollback` or `hotfix`    | outageEvent, fire, page     |
| `lane`               | One parallel editor pane when `Quill Swarm` runs multiple agents concurrently                                     | pane, track, stream         |
| `flowState`          | The player-triggered burst activated when the Flow meter fills                                                    | rush, overdrive, frenzy     |
| `goldenPrompt`       | The random drifting sticky-note burst event (10 s of perfect vibes)                                               | balloon, bonusPrompt        |
| `reviewQueue`        | Previously LGTM'd hunks still in the pipeline that can be reviewed for free during token rate limits              | backlogReview, pendingQueue |
| `squawk`             | The in-game workplace chat app carrying channels, push banners, bots, and coworker DM decisions                   | slack, chatApp, feed        |
| `tool`               | An upgrade bought with `$` (`upgrades.tools`): models, token plan, pipeline automation, infra                     | item, gear, purchase        |
| `skill`              | An upgrade bought with `XP` (`upgrades.skills`): prompting, reviewing, testing, ops, delegation, product          | talent, perk, node          |
| `practice`           | An engineering safety upgrade bought with `Lessons` (`upgrades.practices`): linter, type check, scanner, staging  | policy, process, guard      |
| `jobHop`             | Prestige reset (story-driven at Act 2 -> 3 in V1; repeatable in V1.1) tracking `lifetimeArr`, `hops`, and `perks` | prestige, reset, rebirth    |
