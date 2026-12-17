# LGTM: engineering standards

How the code is written. Game design lives in [`spec-v1.md`](spec-v1.md). This doc decides how we build it.
When the two disagree about code, this one wins. A change to a rule here is made with an ADR (§13).

**North star: readability.** Code is read many more times than it's written. Every choice optimizes for the next
person (or agent) who opens the file cold. When readability and cleverness conflict, readability wins. When
readability and performance conflict, readability wins until a measurement (§9) says otherwise.

---

## 1. Stack

| Concern | Choice | Why |
| --- | --- | --- |
| Language | **TypeScript**, `strict` + the extra flags in §4 | types are documentation the compiler checks |
| Build / dev | **Vite** (dev dependency only) | dev server + hot reload, a minified and hashed static build, pairs with Vitest; outputs a plain folder that Capacitor wraps as-is |
| Unit tests | **Vitest** (+ **fast-check** for property tests) | same config as Vite, fast |
| E2E | **Playwright** | real browsers, phone viewports, screenshots |
| Lint / format | **ESLint** (`typescript-eslint` strict-type-checked) + **Prettier** | one style, no debates |
| Runtime deps | **none** | everything we ship is ours and readable |
| Node | current LTS, pinned in `.nvmrc` + `engines` | reproducible |

Dev dependencies are added only when they clearly earn their place, and the reason goes in the PR description.

### Builds: one source, two targets
| Target | Command | Output | Differences |
| --- | --- | --- | --- |
| Web / PWA (`lgtm.onlyadmins.net`, NAS) | `npm run build` | `dist/` | registers the service worker for offline play |
| Android (Google Play) | `npm run build:android` → `cap sync` | `dist/` → `mobile/` (Capacitor, like Haul) | no service worker (assets are already local); loads the native bridge (back button, status bar, haptics) |

- `base: "./"` (relative asset paths), so the same build works on GitHub Pages, the NAS and Capacitor's local server.
- The target is a Vite **mode**, and the code branches on `import.meta.env.MODE` in **one** place
  (`platform/target.ts`). Haul patches `index.html` with string replaces in `sync-web.mjs` to do this; we don't.
- **No `vite-plugin-pwa`** (Workbox brings a large dependency tree and hidden behavior). The service worker is a
  small hand-written file, like Haul's, and its precache list comes from Vite's build manifest.
- Nothing from Vite ships at runtime. If Vite ever has to go, a ~50-line esbuild script can replace it, because
  the app doesn't depend on any Vite-only features beyond `import.meta.env`.

---

## 2. Architecture

### Functional core, imperative shell
- **`src/core/` is pure and deterministic.** Every state change goes through one function:
  `step(state, command, ctx) → { state, events }`.
  - No DOM, no `window`, no storage, no audio.
  - No `Date.now()`, no `Math.random()`. Time arrives as `dt` and randomness as a seeded `Rng` inside `ctx`.
  - Same inputs, same outputs, always. That makes it testable without mocks, simulatable at 1000× speed, and
    replayable.
- **The shell** owns the loop, input, rendering, audio, storage and haptics. It turns input into `Command`s and
  reacts to `DomainEvent`s. It never changes game state directly.

### Data flow (one direction only)
```
input ──► Command ──► core.step() ──► new GameState + DomainEvent[] ──► render / ui / audio / storage
                          ▲
                fixed tick (dt), seeded rng
```
- The simulation runs at a **fixed tick** (e.g. 10 Hz) and is decoupled from `requestAnimationFrame` rendering.
  Rendering interpolates and never feeds back into the sim.
- `GameState` is **one plain, serializable object**: no classes, no functions, no `Map`/`Set`, no cycles. Saving
  it is a `JSON.stringify`.

### Folder layout
```
lgtm/
├── index.html
├── src/
│   ├── main.ts              composition root: wires core + shell + platform. The only file that knows everything.
│   ├── core/                pure game logic
│   │   ├── state.ts         GameState type + createInitialState()
│   │   ├── step.ts          step(): the single entry point
│   │   ├── commands.ts      Command union
│   │   ├── events.ts        DomainEvent union
│   │   ├── rng.ts           seeded RNG
│   │   ├── units.ts         branded number types (Dollars, Tokens, Xp...)
│   │   ├── formulas.ts      named, documented math (costs, hazard, growth)
│   │   ├── <feature>/       pipeline/, review/, bugs/, incidents/, economy/, story/, ...
│   │   └── content/         typed game data (tickets, models, bugs, events, dialogue, upgrades)
│   ├── shell/               game loop, input → commands, event dispatch
│   ├── render/              editor, pipeline conveyor, fx canvas, desk
│   ├── ui/                  panels, Squawk, dialogs, tutorial
│   └── platform/            storage, audio, haptics, clock: thin adapters over browser APIs
├── e2e/                     Playwright specs
├── tools/                   balance-sim.ts, check-targets.ts, compare-playtest.ts
└── docs/                    spec, engineering, architecture, balance, targets, adr/
```
Unit tests sit **next to the code** (`pipeline.ts` + `pipeline.test.ts`).

### Dependency rules (enforced by lint, not by trust)
- `core/` imports only from `core/`.
- `shell/` imports `core/`. `render/` and `ui/` import `core/` *types* and read state; they send commands through
  the shell and never import each other's internals.
- `platform/` is imported only by `main.ts` and `shell/`.
- No circular imports (lint-checked).

---

## 3. Code style

### Naming
- Names say what something *is* or *does*. If you need a comment to explain a name, rename it.
- `camelCase` for values and functions, `PascalCase` for types, `UPPER_SNAKE_CASE` only for true module-level
  constants.
- Functions are verbs (`openPullRequest`, `rollIncident`). Booleans read as questions (`isMerged`, `hasCoverage`,
  `canAfford`).
- **Units go in the name** when the type doesn't carry them: `durationMs`, `ratePerSec`, `chancePct`.
- Domain words are used consistently: one word per concept, defined once in `docs/architecture.md` (a hunk is
  always a *hunk*, never also a "chunk" or "block").
- Abbreviations only when the domain uses them (`pr`, `ci`, `arr`, `id`). Never `tmp`, `mgr`, `cfg`, `data2`.

### Files & functions
- **One concept per file.** File names in `kebab-case.ts`, named after their main export.
- **Named exports only.** No default exports, no barrel files that hide where things live.
- Files stay around **≤ 300 lines** and functions around **≤ 40 lines** (lint warning, not a hard error). Past
  that, split by concept.
- **Early returns** over nested `if`s. Max nesting depth of 3. No nested ternaries.
- Pure functions by default. A function that mutates or does I/O says so in its name (`writeSave`, `playSound`).

### Comments
- Explain **why**, never **what**. The code says what.
- Public functions in `core/` get a one-line TSDoc summary. Formulas get a comment with the intent and a link to the
  spec section or ADR that justifies them.
- No commented-out code. No `TODO`s on `main`: they become tasks in `docs/todo.md`.

### State updates
- Core state updates are **immutable**: return new objects with small helpers. No hidden mutation.
- The one exception is hot render paths (particles, pooled DOM rows). They may mutate their own *render-local*
  objects, never `GameState`.

### Errors
- **Core functions are total.** An invalid command (can't afford it, wrong stage) returns the state unchanged plus
  a `CommandRejected` event with a reason. Game rules never throw.
- Throw only for **programmer errors**: `assertNever`, `invariant(condition, message)`.
- The shell catches at **boundaries** (storage, audio, file import) and degrades gracefully: no sound is fine, a
  lost save is not.
- Parsing external data (saves, imports, URL params) returns a `Result<T, ParseError>`.

---

## 4. Types

- `tsconfig`: `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noImplicitOverride`,
  `noFallthroughCasesInSwitch`, `noPropertyAccessFromIndexSignature`, `verbatimModuleSyntax`.
- **Banned:** `any`, `@ts-ignore`/`@ts-expect-error` (except in a test that asserts a type error), non-null `!`,
  and `as` casts. The exception is a single validated boundary per input source (`parseSave`, `parseUrlParams`).
- **Discriminated unions** for commands, events, pipeline stages and minigame states. Every `switch` over a union
  ends in `assertNever`.
- **Branded number types** (`Dollars`, `Tokens`, `Xp`, `Lessons`, `Seconds`) so mixing currencies or units is a
  compile error. They're constructed only through small named helpers.
- **No `enum`s.** Use string literal unions and `as const` objects.
- Content uses `satisfies`, so the data is checked while keeping its literal types. Ids are derived types
  (`type TicketId = (typeof TICKETS)[number]["id"]`), so a typo in a reference doesn't compile.
- Prefer `readonly` arrays and properties in `core/` types.

---

## 5. Content & data

- All tuning numbers and all game text live in `src/core/content/`. **No magic numbers** in logic: a number in
  logic is either `0`, `1`, or a named constant with a comment.
- Content is **data, not code**. Adding a ticket, bug type, dialogue line or upgrade means adding data. If it
  needs a new `if`, the content model is missing a field, so fix the model.
- Formulas (costs, hazard, growth) live in `core/formulas.ts` as small named pure functions with tests. Content
  refers to them by name.
- Content validation tests check that ids are unique, every reference resolves, ranges are sane (chances in
  `[0, 1]`, costs > 0), every bug type has a tell and at least one template, and every unlock is reachable.

---

## 6. Randomness, time & determinism

- One seeded PRNG (small, documented, tested for distribution). The seed is in the save.
- Sub-streams per system (`rng.fork("incidents")`), so adding a random roll in one system doesn't shift every
  other system's rolls and break golden tests.
- Offline progress is computed by the same `step()` (chunked), not by a separate approximation. One code path.
- **Replays:** a save + its seed + the command log reproduce any session exactly. A bug report is a replay file.

---

## 7. Persistence

- The save is `{ version, savedAt, state }`. `version` is an integer that increases with every schema change.
- **Migrations** are pure functions `vN → vN+1`, applied in order and never edited once shipped.
- On load: parse → migrate → **validate and clamp** (never trust stored data) → use. A broken save is kept as a
  backup and reported, never silently overwritten.
- Autosave every few seconds and on `pagehide`. Writes go through `platform/storage.ts` only.
- 3 slots plus file export/import, from the first release.

---

## 8. Testing

| Layer | Tool | What | Rule |
| --- | --- | --- | --- |
| Unit | Vitest | every `core/` module | no mocks needed (it's pure), < 10 s for the whole suite |
| Property | fast-check | invariants: currencies never negative, costs rise with level, bulk-buy == repeated single buys, `step()` deterministic | runs in the unit suite |
| Content | Vitest | the validation in §5 | blocks bad data |
| Golden sim | Vitest + `tools/balance-sim.ts` | fixed seeds → recorded summary snapshot | balance changes show up as a reviewed diff |
| Migration | Vitest | a fixture save from every version loads and validates | a fixture is added with every schema bump |
| Targets | `tools/check-targets.ts` | design metrics within range (spec Rule zero) | fails CI like a test |
| E2E | Playwright | first-60-seconds smoke; layout matrix screenshots (360×800 → 1280×800, large text, huge numbers) | runs on every push |

- Tests read like specifications: `it("bounces the PR back when CI catches an off-by-one")`.
  Arrange / act / assert, one behavior per test.
- Coverage: `core/` ≥ 90 % lines and branches, enforced. The shell is covered by E2E, not by mocks.
- A bug fix starts with a failing test that reproduces it.

---

## 9. Performance

Budgets are tests or CI checks, not hopes:

| Budget | Target |
| --- | --- |
| JS bundle | ≤ 220 KB gzip (ADR 002) |
| Cold boot on a mid-range phone | < 1 s to interactive |
| Frame rate while code streams | 60 fps (no long tasks > 50 ms) |
| Idle DOM mutations | 0 per second when nothing changes |
| `step()` | < 1 ms per tick at late-game state size |

- **The editor:** DOM rows in a virtualized list (≤ ~40 live nodes). Reads and writes are batched once per frame,
  and writes are **guarded** (only touch the DOM when the value changed).
- One canvas overlay for particles and confetti, with pooled objects and DPR capped at 2.
- Assets: one sprite/icon atlas, subset and bundled fonts, synthesized audio (no audio files).
- Optimize only after measuring, and put the measurement in the PR.

---

## 10. Accessibility

- Semantic HTML: real `<button>`s, headings, lists. No clickable `<div>`s.
- Every action works with a keyboard on desktop. Focus is visible and managed in dialogs.
- Important events are announced through an `aria-live` region (ship, incident, promotion).
- `prefers-reduced-motion` respected, plus an in-game toggle. No flashing above safe thresholds.
- Touch targets ≥ 44 px. Color is never the only signal (bugs and states also have icons or text).

---

## 11. Security & privacy

- No secrets in the client, ever. The vault pre-commit hook runs, plus a secret scan in CI.
- No third-party scripts, trackers or CDNs. A strict CSP.
- The playtest log stays on the device unless the player exports it.
- `npm audit` in CI. Keep the dependency tree small (there are no runtime deps).

---

## 12. Tooling & CI

- `npm run dev` (Vite), `npm run build`, `npm test`, `npm run e2e`, `npm run sim`, and **`npm run check`** =
  `tsc --noEmit` + ESLint (**zero warnings**) + Prettier check + Vitest + content validation + target checks.
- `npm run check` must pass before every commit. CI (GitHub Actions on the public repo) runs `check` + `e2e` +
  `build` + budget checks on every push.
- Dev-only tools, stripped from production builds: `?debug=1` overlay (FPS, state inspector, metrics, event log),
  `?speed=N` time warp, `?act=N&seed=S` jump, and replay loading.

---

## 13. Workflow

- **Small, single-purpose changes.** One task, one commit or PR, with a message of `lgtm: <summary>` (vault style).
- **Every change is reviewed before it lands.** It's read for real: run `/code-review` on it, and its findings are
  fixed or answered.
- The PR description says **what**, **why**, and the **evidence**: test output, sim before → after, screenshots
  for UI.
- **ADRs** in `docs/adr/NNN-title.md` for decisions that are hard to reverse or easy to argue about (stack, state
  shape, save format, rendering approach). Each is short: context → decision → consequences.
- Docs stay true. A change that alters behavior updates `README.md`, `docs/architecture.md` or this file in the
  same change.

### Definition of done
- [ ] `npm run check` passes with zero warnings
- [ ] tests added or updated (a failing test first, for bug fixes)
- [ ] no new `any`, casts, TODOs or dead code
- [ ] the layout matrix screenshots were checked (UI changes)
- [ ] sim before → after is recorded in `docs/balance.md` (balance changes)
- [ ] docs and ADRs updated
- [ ] reviewed, and findings addressed

---

## Appendix: what "readable" looks like here

```ts
/** Advances every open PR one stage when its timer finishes. */
export function advancePipeline(state: GameState, dt: Seconds): StepResult {
  const events: DomainEvent[] = [];
  const pullRequests = state.pipeline.pullRequests.map((pr) => {
    const remaining = seconds(pr.stageRemaining - dt);
    if (remaining > 0) return { ...pr, stageRemaining: remaining };

    const next = nextStage(pr.stage);
    events.push({ type: "PrAdvanced", prId: pr.id, from: pr.stage, to: next });
    return { ...pr, stage: next, stageRemaining: stageDuration(next, state.upgrades) };
  });

  return { state: { ...state, pipeline: { ...state.pipeline, pullRequests } }, events };
}
```

The name says what it does, there's one level of branching, the types carry the units, a domain event is emitted
instead of a side effect, and there's nothing clever in it.
