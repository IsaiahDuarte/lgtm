# LGTM: Act 1 & Full V1 Pacing Targets

Authoritative design source: [`spec-v1.md`](spec-v1.md) (Rule Zero & §8).
Automated gate: [`tools/check-targets.ts`](../tools/check-targets.ts) (runs in `npm run check`, enforcing **28 Act 1** + **29 Full V1 3-Act** = **57 total targets**).
Simulation harness: [`tools/balance-sim.ts`](../tools/balance-sim.ts) over training seeds `[101, 202, 303, 404, 505]` (and holdout verification seeds `[606, 707, 808]` via `HOLDOUT=1`) for both `careful` and `yolo` human-speed bots.

Every number below is a measurable contract enforced by CI. A content knob change is kept only when the multi-seed data satisfies these ranges and is recorded in [`balance.md`](balance.md).

## Act 1 Completion Definition

- **Act 1 complete:** all **20 Act 1 story tickets** (`t-01-blue-button` through `t-20-q4-demo-polish`) shipped to prod (`storyTicketsShipped === 20`).
- Escaped `stub` bugs insert extra bug tickets (`t-bug-*`) into the sprint backlog ahead of remaining story tickets; those count toward `ticketsShipped` and take real time to clear, but do not skip story tickets.

## Human-Speed Bot Cost Model (`spec-v1.md` §8)

The simulator never plays at 0 ms bot speed. Every human action consumes real-time delay via a non-overlapping action lock (`busyUntilSec`):

| Human action                                      | Modeled cost                                                                                                                                                    | Spec reference                  |
| ------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------- |
| Swipe LGTM / Prompt / Commit / Buy / Flow tap     | `0.6 s`                                                                                                                                                         | ~0.6 s per swipe or button tap  |
| Tap-to-review hunk                                | `1.5–3.0 s` (base `1.4 s` + `0.22 s/line`, scaled by `1 / (1 + review_speed_pct)` and capped in `[1.0, 3.2] s`)                                                 | 1.5–3.0 s per tap-review        |
| Banner / manual PR / Golden Prompt reaction delay | `1.2 s` before tapping drifting Golden Prompt, manual Merge/Deploy, or bounced PR                                                                               | ~1.0–1.5 s human reaction delay |
| Incident log triage                               | `1.2 s` alert reaction + `5.2 s` per root-cause tap + occasional decoy tap (`25 %` chance) + `1.8 s` resolution pick → `~18–26 s` MTTR (B/A-tier human average) | B/A-tier human average          |

Two distinct personalities run every seed:

- **`careful`:** tap-reviews ~70 % of hunks (90 % bug accuracy, 96 % with Bug Sense), reviews the Review Queue during token rate-limit downtime, prioritizes Reviewing / Testing / Practices + balanced Tools, resolves incidents via **Rollback**.
- **`yolo`:** swipes LGTM on ~95 % of hunks (tap-reviews ~5 %), touches the Review Queue only when completely out of tokens with no pending hunks or PRs, prioritizes Prompting / Token Plan / Pipeline / Infra Tools + Lessons Practices funded by incidents, resolves incidents via **Hotfix**.

## Act 1 Target Ranges (Enforced by `tools/check-targets.ts`)

All per-personality targets are evaluated against the **5-seed mean** across `[101, 202, 303, 404, 505]` (and no seed may fail to complete Act 1).

| Metric                                  | Target range                            | Applies to                         | How it is measured                                                                                                                                                                                                                                                                                            |
| --------------------------------------- | --------------------------------------- | ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **First purchase**                      | `<= 5.0 s`                              | Careful & YOLO (mean & every seed) | `elapsedSec` of the first `UpgradePurchased` event                                                                                                                                                                                                                                                            |
| **Early buy cadence (0–3 min)**         | median gap `5.0–20.0 s` and `>= 4` buys | Careful & YOLO (mean)              | Median interval between consecutive purchases with timestamp `<= 180 s`                                                                                                                                                                                                                                       |
| **First 10 min buy cadence (0–10 min)** | median gap `10.0–45.0 s`                | Careful & YOLO (mean)              | Median interval between consecutive purchases with timestamp `<= 600 s`                                                                                                                                                                                                                                       |
| **Max dry spell**                       | `<= 90.0 s`                             | Careful & YOLO (mean)              | Longest continuous active interval with zero affordable unlocked upgrades across all categories                                                                                                                                                                                                               |
| **Dead time share**                     | `< 10.0 %`                              | Careful & YOLO (mean)              | `100 * state.stats.deadTimeSec / state.stats.activeTimeSec`                                                                                                                                                                                                                                                   |
| **First automation (`auto_commit`)**    | `180–300 s` (3–5 min)                   | Careful & YOLO (mean)              | `elapsedSec` when `auto_commit` is purchased                                                                                                                                                                                                                                                                  |
| **First model jump (`quill-chat`)**     | `180–330 s` (~4 min)                    | Careful & YOLO (mean)              | `elapsedSec` when `quill_chat` is purchased                                                                                                                                                                                                                                                                   |
| **First incident (scripted)**           | `700–760 s` (~12 min)                   | Careful & YOLO (mean)              | `elapsedSec` of first `IncidentTriggered` event (`scriptedFirstIncident` at 720 s + 3 s warning)                                                                                                                                                                                                              |
| **Golden Prompt income share**          | `10.0–15.0 %`                           | Careful & YOLO (mean)              | `100 * (directBonusDollars + boostDeltaDollars) / totalDollarsEarned`, where `directBonusDollars` is cash burst from `TapGoldenPrompt`, `boostDeltaDollars` is stream-time saved by active Golden Prompt `× dollarsPerSec`, and `totalDollarsEarned = passiveDollars + milestoneDollars + directBonusDollars` |
| **Incident rate**                       | `<= 1.0` per `120 s` active play        | Careful & YOLO (mean)              | `incidentCount / (activeTimeSec / 120)`                                                                                                                                                                                                                                                                       |
| **YOLO vs. Careful incident ratio**     | `2.0x–4.0x`                             | Cross-personality mean ratio       | `yoloMeanIncidents / carefulMeanIncidents`                                                                                                                                                                                                                                                                    |
| **Act 1 completion time**               | `1500–1800 s` (25–30 min)               | Careful & YOLO (mean)              | `elapsedSec` when the 20th Act 1 story ticket ships                                                                                                                                                                                                                                                           |
| **Careful vs. YOLO parity**             | within `+-15.0 %`                       | Cross-personality mean ratio       | `abs(carefulMeanTime - yoloMeanTime) / ((carefulMeanTime + yoloMeanTime) / 2) <= 0.15`                                                                                                                                                                                                                        |

## Full V1 3-Act Campaign Target Ranges (Enforced by `tools/check-targets.ts`)

The Full V1 3-Act campaign simulator (`tools/sim/campaign-runner.ts`, `dt = 0.2 s` — matching Act 1's exact `0.2 s` human-cost grid with zero quantization bias) runs from `createInitialState(seed)` through **Act 1 → Promotion → Act 2 → Layoffs → Act 2 Bosses → Job Hop → Act 3 → Act 3 Bosses → Finale (`The PR`) → Ending**.

### Acts 2–3 Human-Speed Bot Extensions

- **Active prompting on all models:** Both Careful and YOLO bots continue pressing `Prompt` at human tap speed (`0.6 s`) on any empty lane across all models (`tab-complete` through `quill-swarm`) alongside engine auto-prompting, and keep their highest unlocked model active via `SelectModel` when lower-tier Act 1 models are rebought in Act 3.
- **Careful in Acts 2–3:** Keeps `yoloMode` and `fridayDeploys` OFF, preserves the **exact locked Act 1 review profile across all 3 acts** (`78 %` review chance / `65 %` in Flow, `50 %` Hold-to-Skim `1.0 s` share and `50 %` tap-review `1.0–3.2 s` in Acts 2–3), resolves Swarm merge conflicts after `1.2 s` reaction + `1.6 s` read (`92 %` accuracy), chooses `senior_title` on Job Hop, and selects **Review (`ending_review_true`)** on The PR.
- **YOLO in Acts 2–3:** Enables `yoloMode` and `fridayDeploys` once unlocked, resolves Swarm merge conflicts after `1.2 s` reaction + `0.9 s` read (`75 %` accuracy), chooses `senior_title` on Job Hop, and selects **LGTM (`ending_lgtm_chaos`)** on The PR.
- **Steady human-speed bosses (no bursts):** All Act 2–3 bosses (`act2_the_audit`, `act2_3am_sev1`, `act3_launch_day`, `act3_the_pr`) are played strictly via steady human-paced `TriggerBossAction` intervals (`1.2 s` initial reaction + `0.9 s` rapid scale tap for Launch Day, `1.0–3.2 s` diff scan for Audit / The PR gauntlet, `1.5–5.2 s` MTTR-scaled triage for 3 am Sev-1) without relying on Flow State or Golden Prompt bursts.

### Full V1 Targets (`tools/sim/campaign-targets.ts`)

All 29 checks below are enforced on training seeds `[101, 202, 303, 404, 505]` in `npm run check:targets` and verified on holdout seeds `[606, 707, 808]` in `tools/balance-sim.test.ts`:

| Metric                                         | Target range                 | Applies to                                                  | How it is measured                                                                                                                |
| ---------------------------------------------- | ---------------------------- | ----------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| **V1 campaign completed (zero softlocks)**     | `100 %` of seeds             | Careful & YOLO (every seed)                                 | `state.ending !== null` before hard safety cap (`21,600 s`)                                                                       |
| **Act 1 → Act 2 promotion reached**            | `100 %` of seeds             | Careful & YOLO (every seed)                                 | `ActAdvanced` (`1 → 2`) emitted on every seed                                                                                     |
| **Act 2 layoffs + Job Hop to Act 3**           | `100 %` of seeds             | Careful & YOLO (every seed)                                 | Both `LayoffsTriggered` and `JobHopCompleted` emitted on every seed                                                               |
| **All Act 2–3 bosses defeated (0 fails)**      | `4/4` bosses, `0` fails      | Careful & YOLO (every seed)                                 | `act2_the_audit`, `act2_3am_sev1`, `act3_launch_day`, `act3_the_pr` all in `defeatedBossIds`, zero `BossCompleted(victory=false)` |
| **Expected V1 ending reached**                 | `100 %` matched              | Careful (`ending_review_true`) & YOLO (`ending_lgtm_chaos`) | `state.ending.chosenEndingId` matches personality's finale choice on every seed                                                   |
| **Act 1 duration to promotion (25–31 min)**    | `1500–1860 s`                | Careful & YOLO (mean)                                       | `act2StartSec` (`ActAdvanced` 1 → 2)                                                                                              |
| **Act 2 duration (45–55 min)**                 | `2700–3300 s`                | Careful & YOLO (mean)                                       | `jobHopSec - act2StartSec`                                                                                                        |
| **Act 3 duration (60–75 min)**                 | `3600–4500 s`                | Careful & YOLO (mean)                                       | `totalCampaignSec - jobHopSec`                                                                                                    |
| **Total V1 campaign time (2.5–3.0 h)**         | `9000–10800 s`               | Careful & YOLO (mean)                                       | `elapsedSec` when V1 ending is reached                                                                                            |
| **Act 2 dead time share**                      | `< 10.0 %`                   | Careful & YOLO (mean)                                       | `100 * act2DeadTimeSec / act2ActiveTimeSec`                                                                                       |
| **Act 3 dead time share**                      | `< 10.0 %`                   | Careful & YOLO (mean)                                       | `100 * act3DeadTimeSec / act3ActiveTimeSec`                                                                                       |
| **Act 2 max dry spell & buy cadence**          | `<= 90.0 s` and `>= 12` buys | Careful & YOLO (mean)                                       | Longest Act 2 active stretch with zero affordable upgrades + total Act 2 buys                                                     |
| **Act 3 max dry spell & buy cadence**          | `<= 90.0 s` and `>= 25` buys | Careful & YOLO (mean)                                       | Longest Act 3 active stretch with zero affordable upgrades + total Act 3 buys                                                     |
| **YOLO Mode unlocked & active (all seeds)**    | `>= 100` YOLO hunks/seed     | YOLO (every seed)                                           | `state.stats.yoloHunksAccepted >= 100` on every seed (verifies `yolo_mode_unlock` is bought and toggled ON during the campaign)   |
| **Full V1 YOLO / Careful incident ratio**      | `2.0x–4.5x`                  | Cross-personality mean ratio                                | `yoloMeanIncidents / carefulMeanIncidents`                                                                                        |
| **Full V1 Careful vs. YOLO total time parity** | within `+-15.0 %`            | Cross-personality mean ratio                                | `abs(carefulTotal - yoloTotal) / ((carefulTotal + yoloTotal) / 2) <= 0.15`                                                        |

## Variant Comparison (`VARIANT=...`)

Per Rule Zero #4, `tools/balance-sim.ts` accepts `VARIANT=<name>`, `MODE=act1|campaign|all`, `HOLDOUT=1`, `CAMPAIGN_DT=<sec>`, or `SEEDS=101,202,...` so candidate knob sets can be compared side-by-side on identical seeds before deciding what to keep.

## Real Playtest Calibration

`tools/compare-playtest.ts <path-to-log.json>` aligns a local playtest log exported from Settings against both the Careful and YOLO baselines and estimates the player's **human-speed factor** (`playerTime / simTime`) to expose any wall or pacing gap missed by the modeled bot.
