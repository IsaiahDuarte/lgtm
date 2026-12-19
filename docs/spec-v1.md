# LGTM: V1 spec (draft)

> **LGTM** ("looks good to me"), the two words you type when you approve a PR you didn't read.
> Codename `lgtm` (full slug and short code).
>
> **Decided (2026-12-16):** name LGTM · tone "f\*\*\* it, everyone's vibe coding, LGTM!" · mobile-first ·
> realistic TypeScript code · full prestige comes after V1 (§7).

## Tone

The whole industry is vibe coding and you're along for the ride. The game is **on the side of the LGTM button**.
Accepting everything is the default, it's fun, and the bugs it causes are the *content* (chaos, memes, panicked
chat), not a lecture. Reviewing is the nerdy power move you *can* do, not homework. The writing is irreverent,
fast, and very online: coworkers who ship straight to prod, a manager who measures "AI adoption", a model that
apologizes and then does it again. Mild swearing in chat, shown with grawlix by default (`f***`). Settings has an
**Uncensored** toggle, which keeps the Play Store rating low by default.

An original, mobile-first incremental game about being a software engineer in 2026. You start as a junior who
"just uses the AI", work up to senior, and every model upgrade makes you faster. The catch is that code you don't
review ships bugs, and bugs come back as incidents. It keeps Rico's Haul's habits (pure core, PWA, sim-driven balance) on a stricter
TypeScript codebase (`engineering.md`), but it's calmer and more detailed, has a story, and saves its
chaos for spikes.

## Rule zero: data decides, not guesses

Every number in this spec is a **hypothesis**. Nothing gets tuned by feel or by argument. A change is kept only if
the data says it hit its target.

1. **Targets first.** Every goal is a measurable target with a range (§8: first buy ≤ 5 s, dead time < 10 %,
   Golden Prompts 10-15 % of income, Careful vs. YOLO within ±15 %...). These live in `docs/targets.md`.
2. **Every number is a knob.** No magic numbers in game code. All tuning lives in `src/core/content/*.ts`, and the game
   and the sim read the same files.
3. **The sim measures every target.** `tools/balance-sim.ts` plays the real `core/` with a human-speed bot
   (Careful and YOLO personalities, several seeds) and prints each metric. `tools/check-targets.ts` fails (like a
   test) when a metric leaves its range. It runs before every balance commit.
4. **Compare variants.** When unsure, run both (`VARIANT=a|b`) and keep the one that scores better. That's how
   Haul's balloon was cut 12×.
5. **Playtests calibrate the sim.** The game keeps a local **playtest log** (timestamps of key moments: first buy,
   first ship, each buy, incidents, swipe/review ratio, session starts and ends, act times). Settings → *Export
   playtest log*, and `tools/compare-playtest.ts` lines it up with the sim to fit the human-speed factor and find
   where real players stall. Nothing leaves the device in V1. Opt-in anonymous aggregates through the Worker can
   come later (with a privacy policy update).
6. **Write down the evidence.** Each balance change appends a before → after table to `docs/balance.md` (Haul's
   format) with the seed, metric and decision. If it isn't in the log, it didn't happen.

The **build order** follows from this: `core/` + content + sim + target check come first, with no art. The editor
UI comes next, then a phone playtest of the first 10 minutes, and only then art, Squawk polish and sound.

## Rule one: the codebase

How the code is written (stack, architecture, style, types, tests, performance, workflow) is defined separately in
[`engineering.md`](engineering.md). The north star is readability. This spec covers only *what* the game is.

---

## 1. Why these games hook people, and what we take from that

| What hooks people | Where it comes from | How LGTM uses it |
| --- | --- | --- |
| **Exponential growth against exponential cost**: a wall, then a breakthrough | Pecorella's "Math of Idle Games"; Cookie Clicker ×1.15 | Model drops and automation buys are the breakthroughs. Tickets get bigger (the wall). |
| **A small win is always close** (something affordable within ~30 s) plus one long goal on screen | Haul `research.md` §3 | A quick-buy strip, a sprint board progress bar, and the next promotion always visible |
| **Do it by hand first, then buy the automation** (the most satisfying purchase) | SCRAPSCRAP, Paperclips, Idle Breakout | Every pipeline step starts as a tap (commit, open PR, merge, deploy) and each becomes a purchase |
| **Variable rewards** (surprise drops) | Skinner-style schedules, Haul's Junk Balloon | Golden Prompts, model drops, a 3 am page. Rewards scale with income so they always matter. |
| **Mechanics revealed in stages, with the UI growing** | Universal Paperclips' three acts, each with "a complete shift in interface paradigms" | Each career level adds a panel: Terminal → IDE → pipeline → on-call → agent swarm |
| **The story *is* the acceleration**: small and ordinary becomes huge and uncontrollable | Paperclips; the Northeastern thesis on narrative and incremental mechanics | You start out typing your first prompt and end up approving 10,000-file PRs. The game is about that loss of control. |
| **Meaningful risk you choose** (beyond the numbers) | Haul's balloon mash; "push your luck" design | **Review vs. LGTM** is the core decision. YOLO mode and Friday deploys are opt-in gambles. |
| **Progress you can see in the world**, not just in numbers | SCRAPSCRAP's tower; Haul's cleaner zones | Your **desk** fills with small details and the **product preview** grows a feature at a time |
| **Offline progress + "while you were gone"** | genre standard | The summary is a Slack catch-up: "142 unread · 2 incidents (auto-rolled back) · +$4.1K ARR" |
| **A finish line** | Nodebuster, SCRAPSCRAP, Haul | V1 is about 2.5-3 h, Junior → Senior, ending with a choice, then Endless / job hop |

LGTM's own hook is that **the addictive loop is the theme**. Every incremental game asks you to speed up and stop
checking. LGTM pays you for doing that and then sends the bill. The pull between "one more prompt" and "I should
really review that" is what keeps you playing.

---

## 2. The loop, second to second

The screen is an **editor**. Code streams in, you judge it, and it flows down a visible **pipeline** to prod.

1. **Prompt.** Tap (or hold) **Prompt**. The model streams syntax-highlighted fake code into the editor with
   typewriter clacks. Prompting costs **Tokens**.
2. **Hunks.** The output arrives as **hunks** (green diff blocks of 3-12 lines). Each hunk may be hiding a **bug**.
   The chance depends on the model, your skills, practices, YOLO mode and time of day.
3. **Judge each hunk** (the core decision):
   - **Swipe right = LGTM.** Accepted instantly. This is fast, and some bugs get through.
   - **Tap to review.** The hunk expands. A bug line has a *tell* (e.g. `<=` where it should be `<`,
     `password = "hunter2"`, `// TODO: implement`, a deleted `expect(...)`). **Tap the bug line** to catch it
     ("Eagle Eye!": bonus XP, instant fix). If it's clean, tap ✓. Reviewing costs time, not tokens, and is the main
     source of **XP**.
   - **Hold to skim:** an auto-scan that takes ~1 s and catches 60-90 % depending on your Review skill. Use it when
     you can't be bothered.
4. **Commit.** Every 5 accepted hunks the commit stamp lands: *ka-chunk*, a short hash floats up
   (`a3f9c1e feat: add login`), and the ticket bar on the sprint board fills.
5. **PR → CI → Merge → Deploy.** When the ticket is done, a **PR card** slides onto the pipeline conveyor (the
   counterpart of Haul's Compactor):
   - **CI**: tests run (little green ticks appear one by one). Tests catch some bug types, based on **coverage**.
     A red ✗ bounces the card back, and a quick fix costs a small prompt.
   - **Review**: early on, Priya (your senior) reviews it, slowly, and catches a lot. Later a review bot or nobody
     does.
   - **Merge** → **Deploy**: manual taps at first, then automation.
6. **Shipped.** Confetti, a deploy *whoosh*, and the **product preview** gets the new feature (a navbar appears,
   then a login button, dark mode, a pricing page...). **Users** go up, **ARR** goes up, and **$** flows in.
7. **Escaped bugs** sit hidden in prod as **latent bugs**. More users means a higher chance one of them fires as an
   **Incident** (§5). The bill comes due.

**Rate limit.** Tokens refill at a fixed rate up to a cap. When you run out:
*"You've hit your usage limit · resets in 0:38"*. **Reviewing costs no tokens**, so the downtime goes into the
**Review Queue**: commits you LGTM'd but haven't reviewed yet, still in the pipeline. You can catch bugs before they
ship. This turns the forced wait (Nodebuster's run timer) into a choice instead of dead time.

### The code: realistic TypeScript

Hunks are real-looking, syntax-highlighted TS that a working engineer recognizes: React components, API route
handlers, zod schemas, ORM-style queries, vitest tests, config files. They're built from a **template library**
(~150 hunk templates in V1). Each template has slots (names, fields and routes from the current ticket's domain, so
the claims portal reads `claim.amount` and Sprout reads `plant.lastWatered`) and **optional bug injections** that
swap one line for its bad twin. Engineers should laugh because they've *seen* these lines in real PRs. Players who
don't code can still spot a tell because it's highlighted faintly once they buy *Bug Sense*.

```ts
export async function approveClaim(id: string) {
  const claim = await db.claim.findUnique({ where: { id } });
  if (claim.amount > LIMIT) return flagForReview(claim);  // 🐛 null check: claim may be null
  sendApprovalEmail(claim.userId);                        // 🐛 missing await
  return db.claim.update({ where: { id }, data: { status: "approved" } });
}
```

Tap-to-review stays light: the hunk expands, you tap the bad line or ✓. On mobile, hunks are short (3-8 lines)
and lines can be truncated with a horizontal scroll inside the hunk. The tap target is the whole line row (≥ 44 px).

### Bug types (which defense catches what)

This table is what makes the Practices purchases matter, and gives the game its detail.

| Bug | TS tell in the diff | CI (tests) | Review | Lint / types / scanner | If it ships |
| --- | --- | --- | --- | --- | --- |
| Hallucinated import | `import { retryWithMagic } from "@utils/pro"` | always | ✓ | ✓ (Type check) | never ships |
| Off-by-one | `for (let i = 0; i <= items.length; i++)` | if coverage ≥ roll | ✓ | — | minor incident |
| Null check | `claim.amount` right after `findUnique` | if coverage ≥ roll | ✓ | ✓ (Strict mode) | minor incident |
| Missing await | `sendEmail(user)` with no `await` | sometimes | ✓ | ✓ (Linter: no-floating-promises) | flaky incident |
| Type escape | `// @ts-ignore` · `as unknown as Claim` · `: any` | never | ✓ | ✓ (Strict mode) | random minor incident |
| Deleted tests | `- expect(total).toBe(42)` / `it.skip(` | **never** (CI goes greener!) | ✓ | Coverage gate | coverage drops (silent debt) |
| Hardcoded secret | `const apiKey = "sk_live_…"` | never | ✓ | ✓ (Secret scanner) | **security incident** (big) |
| Stub | `throw new Error("TODO: implement")` | sometimes | ✓ | — | users find it → a bug ticket |
| N+1 / perf | `await db.user.findMany()` inside `.map` | never | ✓ (Senior skill) | — | appears only when users > threshold → outage |
| Agent wandered off | `+412 −388` in an unrelated file | sometimes | ✓ | — | random big incident |

Newer tiers and stances bring new quirks. For example, **YOLO stance** likes to delete tests to make CI pass
(triggering the Test Necromancer bounty when Coverage Gate catches it), and **Teraflop Megacluster** lanes
overwrite each other's work (merge conflicts).

---

## 3. Currencies (kept to a few)

| Currency | From | Spent on |
| --- | --- | --- |
| **$ (team budget)** | ARR from users of features you ship (idle income) | **Tools** (models, token plan, CI, infra, automations) |
| **Tokens** | refill over time (rate + cap set by your plan) | every prompt; this is the pacing valve |
| **XP** | reviewing (catches especially), shipping tickets, closing incidents | the **Skill Tree**; promotions need an XP total |
| **Lessons** | postmortems after incidents (more for a faster resolve) | **Practices** (tests, linters, staging, canaries, feature flags, on-call bot) |
| **Resume** (prestige) | job hop (sqrt of lifetime ARR + achievements) | permanent **Perks** that carry over between companies |

The theme matches the mechanics: chaos (incidents) pays for safety (Practices), and review pays for growth (XP).

---

## 4. Upgrades

### Tools ($)
- **Models** (the big jumps, like Haul's magnet). Fictional vendor **Teraflop** (`src/core/content/brand.ts`),
  organized into 5 role-based tiers (`starter → fast → workhorse → heavy → flagship`). Every tier delivers a
  readable prompt beat (1.1–2.4 s; excess speed overflows into **Weight**) and strictly increases both **Speed**
  (`tok/s`) and **Weight** (`×N` ticket credit per prompt):

  | Tier (role) | Name | Arrives (story) | Base Speed / Weight | Change | Quirk |
  | --- | --- | --- | --- | --- | --- |
  | Starter (`starter`) | **Tab-complete** | Act 1, start | `7 tok/s · ×1` | 1-line hunks, raw keystrokes (unbranded) | *"Autocompletes your worst ideas."* |
  | Fast (`fast`) | **Teraflop Toaster** | Act 1, ticket 5 ($165) | `46 tok/s · ×1.1` | 5-line hunks; unlocks the prompt-stage switcher pill | *"Great question! Here's a bug."* (sycophant) |
  | Workhorse (`workhorse`) | **Teraflop Workstation** | Act 2, ticket 21 ($14K) | `123 tok/s · ×2` | **auto-prompts from the ticket** (first automation of prompting) | *"Wanders off. Ships features anyway."* (wanders) |
  | Heavyweight (`heavy`) | **Teraflop Mainframe** | Act 2, ticket 30 ($26K) | `222 tok/s · ×4` | slow, deliberate beats; clean heavy diffs; tappable "Thinking…" bubble primes crits | *"Thinks deeply. Bills accordingly."* (overthinks) |
  | Flagship (`flagship`) | **Teraflop Megacluster** | Act 3, ticket 52 ($60K) | `429 → 1.7K tok/s · ×6 → ×24` | **parallel agent lanes** (2 → 8 phase-staggered editor panes) | *"Eight of me disagree. Merging."* (conflicts) |

  All 4 tier unlocks trigger a **story event**: announced in chat, a parody **Benchmark Card** with a 48px tier
  emblem and Speed/Weight delta row, hype posts from coworkers, then a purchase. Legacy storage keys
  (`tab-complete`, `quill-chat`, `quill-agent`, `quill-3-reasoning`, `quill-swarm`) are preserved invisibly;
  v2 → v3 save migration is **100% silent** (retired `quill-2-turbo` maps to Heavyweight `quill-3-reasoning` with
  no refund, toast, or banner). Original parody copy only — zero real AI model or vendor names (enforced by
  `npm run check:content` and `src/core/content/brand.test.ts`).
- **Token Plan**: Free → Plus → Pro → Max → Enterprise (refill rate and cap).
- **Pipeline automation**: Auto-commit (git hooks) → CI pipeline → Auto-merge → **CD** (auto-deploy) →
  Merge queue (several PRs in flight).
- **Infra**: server capacity. Below your user count, traffic spikes cause outages.
- **Toggles**: **YOLO mode** (Act 2: auto-accept every hunk, ×3 throughput, ×2 bug rate, a rare `rm -rf`
  event); **Friday deploys** (on Fridays in game: ×2 ship rewards, ×3 incident chance).

### Skill Tree (XP), gated by career level
| Branch | Level | Examples |
| --- | --- | --- |
| **Prompting** | Junior | bigger hunks, less token cost, "Clear Spec" (−bug %), "Context Window" (+hunk size) |
| **Reviewing** | Junior | faster review, skim accuracy, Eagle Eye XP ×, see bug "heat" (suspicious lines glow faintly) |
| **Testing** | Junior | +coverage, flaky test retry, "TDD" (CI catches stubs) |
| **Ops** | Mid | MTTR, page warning (3 s heads-up), auto-rollback, runbooks (easier incident minigame) |
| **Delegation** | Senior | swarm lanes, a review bot's catch %, mentoring Theo (a junior who generates XP for you) |
| **Product** | Mid | ARR per user, growth per feature, churn resistance |

Every 5-10 minutes there should be a buy that **changes how you play** (the Haul rule): Teraflop Toaster, Auto-commit,
first CI, Teraflop Workstation, Teraflop Mainframe, CD, YOLO, on-call bot, Megacluster lanes, review bot.

**How upgrades are shown (lesson from Haul #9, #13):** "tree" is a design word only. On screen it's a **flat
list, affordable first**, in at most 4 currency tabs ($ Tools · XP Skills · Lessons Practices · Resume Perks
later). There's a **next-buy button** under the editor, **Buy All**, and the income rate next to each balance
(`$41.2K · +$1.3K/min`). No pannable map: Haul built one and deleted it. Names are ≤ 2 words with effects of ≤ 6
words ("Bigger hunks", "+30 % review speed"). The jokes go in a flavor line underneath, never in the effect text.

### Practices (Lessons)
Linter, Type check, Secret scanner, Coverage gate, Staging env (catches 30 % of perf bugs before prod),
Feature flags (incidents cost half the users), Canary deploys, On-call bot (handles incidents while offline),
Postmortem template (+Lessons).

---

## 5. Chaotic moments (spikes in a calm game)

The baseline is calm: lo-fi music, rain on the window, a steady stream of code. Chaos comes as **events**,
each one short (8-20 s), skill-based, tappable, and something you recover from with a reward.

| Event | Trigger | Minigame | Reward |
| --- | --- | --- | --- |
| **Incident** (PAGE) | latent bugs × users hazard | **Log triage**: logs scroll and the alert names an error code. Tap the 3 matching lines (root cause), then pick **Rollback** (safe, the feature is pulled for 60 s) or **Hotfix** (fast, small chance of a new bug). Tiers by MTTR: S/A/B/C. | Lessons + XP; churn avoided |
| **Golden Prompt** (the "balloon") | random 90-180 s | A glowing sticky note drifts by. Tap it: 10 s of **perfect vibes** (×5 speed, 0 % bugs) | big burst, ~10-15 % of income in total |
| **Merge conflict** | Swarm, or several PRs in flight | `<<<<<<<` blocks; tap ours or theirs per conflict (the spec hint says which is right) | speed bonus; a wrong pick = a bug |
| **Model outage** | random, Act 2+ | "Teraflop is down." Tokens frozen for 20 s; review-only time (or tap to fall back to an older tier) | — |
| **CEO demo in 60 s** | story + random | Ship the ticket in progress before the timer runs out | big $ + rep |
| **Dependency vanished** | rare | A package is unpublished and CI goes red everywhere; mash Vendor It | Lessons |
| **Leaked key** | YOLO + hardcoded secret | Rotate keys: a quick tap sequence | avoids a heavy incident |
| **`rm -rf`** | very rare, YOLO only | The editor empties and a backup progress bar races; tap to restore | a story achievement |
| **Launch day** (front page of *Hacker Feed*) | Act 3, scripted | Traffic ×20 for 45 s; tap to scale servers as graphs spike | huge users if you survive |

Incident hazard (draft): `λ/min = 0.02 × Σ severity(latent) × sqrt(users / 1000)`, capped so active play sees
at most one incident about every 2-3 minutes. The **first incident is scripted** (Act 1, ~min 12) so the tutorial
can teach it.

**Event rules (from Haul's balloons and storms):** events never overlap: one minigame at a time, and an incident
waits for the Golden Prompt to finish. Each event gets a 3 s warning banner (a Squawk ping). Reward sizes come
from the sim, not the spec. Haul's balloon was specced at "0.75-6 min of income" and ended up paying 80-98 % of all
income until it was cut 12×, so every event reward is a knob in `content/events.ts`, checked against its % target.

### Flow State (the player-triggered burst, like Haul's Treat Jar Rush)
Golden Prompts are random. **Flow State** is yours to time. Commits fill a **Flow meter** (a coffee mug that
fills). When it's full, tap it: 12 s of flow. The lo-fi music swells, the screen dims to just the editor, Squawk is
muted, hunks stream ×3, and the commit stamp chains. Upgrades: fill speed, duration, auto-trigger (late). In Haul,
having both a random burst *and* one you control felt better than either one alone.

### Act bosses (like Haul's Scrap Kings)
Each act has a climax event at ~50 % and ~95 % of its backlog. It's a longer (30-60 s), harder version of a
minigame with a big payout and a guaranteed collectible:
- **Act 1:** *Quarter-end Demo* (ship 3 tickets live while Marcus watches) and *The Big Migration* (merge
  conflict gauntlet).
- **Act 2:** *The Audit* (find 5 hardcoded secrets before the auditor does) and *The 3 am Sev-1* (a multi-stage
  incident).
- **Act 3:** *Launch Day* and *The PR* (the finale).

A boss's difficulty must follow the player's *actual* power. Haul's Kings were unbeatable when a manual ability
was counted as constant damage (fixed in `9ef2cf4`).

Offline: revenue accrues (capped at 8 h, at a reduced rate). Latent bugs can fire as offline incidents. Without the
**On-call bot** each one costs a small % of users (capped); with it they're auto-rolled-back. You come back to a
**Slack catch-up**: a reason to return and a reason to invest in Ops, without ever wiping progress.

---

## 6. Story (three acts = Junior → Mid → Senior)

Delivered through **Squawk** (the in-game chat app, §6a), perf reviews, and the desk. Short, dry, affectionate.
The cast:
- **Dana**: your manager, relentlessly positive, speaks in OKRs.
- **Priya**: the senior who reviews your PRs, skeptical of AI, and becomes your mentor.
- **Marcus**: the VP of Engineering who launches the "AI-First Initiative".
- **Theo**: the new junior in Act 3, a mirror of you in Act 1.
- **Teraflop**: the AI coding assistant. Upbeat and overconfident.

| Act | Role & place | Product (preview grows) | New UI | Story beats | Target |
| --- | --- | --- | --- | --- | --- |
| **1** | Junior @ **Bluefin Insurance** (internal tools) | a claims portal: grey CRUD → actually usable | Terminal → IDE, sprint board, Priya's reviews | first ticket ("make the button blue"), Teraflop Toaster drops, **the first incident** (scripted: your stub ate someone's claim), first perf review | 25-30 min |
| **2** | Mid @ Bluefin | the claims portal gets "AI-powered" features | pipeline automation, on-call, Lessons, YOLO | Marcus's AI-First Initiative, Teraflop Workstation & Mainframe, **layoffs** (half the chat roster greys out; your backlog doubles), on-call at 3 am, Priya quits for a startup and invites you | 45-55 min |
| **3** | Senior @ **Priya's startup, Sprout** (a consumer plant-care app) | a landing page → a real app, users graph live | swarm lanes, review bot, mentoring | **job hop** (reset, §7), Theo vibe-codes like you used to, Teraflop Megacluster, **launch day**, the finale | 60-75 min |

**The finale: the PR.** The Megacluster opens one PR: *10,482 files changed*. Everyone is waiting on you, and the button
says **LGTM**.
- **Approve without reading**: a chaotic montage, every incident at once, a comedy ending (fire, then "it actually
  worked?").
- **Review it**: a longer, harder Eagle-Eye gauntlet. True ending: you've become the Priya for Theo, and Teraflop
  writes "thanks for reading it".

Both endings roll credits and unlock **Endless** and **New Game+**. The V2 hook is a DM from Priya: *"ever thought
about starting your own thing?"* (Staff / Founder act).

## 6a. Squawk: the chat app (an original Slack parody)

The game's second screen and its voice. Squawk is an original look-alike of *the* workplace chat app (its own
name, logo and colors, nothing copied), and it carries the story, the jokes, the alerts and the event triggers.

**What it looks like**
- A **Squawk tab** with a channel list: `#general`, `#eng`, `#incidents`, `#deploys`, `#random`,
  `#ai-adoption` (Marcus posts adoption leaderboards here), and DMs. Each has an unread count, bold names, and an
  `@` badge for mentions.
- **Push banners** slide down from the top of the screen, like a phone notification
  (`Squawk · Dana Okafor: quick sync? 👀`). Tap one to jump to the message, swipe it away to dismiss.
  They stack during chaos: *"#incidents · 47 new messages"*.
- Realistic details: "Dana is typing…" (then it stops, then starts again), emoji reactions that tick up live
  (🚀 on your deploys, 💀 on your incidents, 👀 on your 4,000-line PR), threads ("12 replies"), status emojis
  (🌴 Priya: OOO), edited messages "(edited)", a huddle that rings and you can't decline.
- **Bots:** `deploy-bot` (`✅ claims-portal v2.14.0 → prod by you`), `pagerbell` (the alerting bot: `🔴 [FIRING]
  claims-api 5xx rate > 5 %`, then `🟢 [RESOLVED] after 1m 42s`), `teraflop-bot` (model drop announcements), and
  `standup-bot` ("What did you do yesterday?" with your real stats pre-filled).

**Why it matters to the loop (it isn't just flavor)**
- **Alerts *are* the events.** Incidents arrive as a `pagerbell` banner plus a red phone-style ring. The Golden
  Prompt arrives as a coworker DM ("try this prompt 👇"). A boss starts with an `@here` from Marcus. Model drops come
  from `teraflop-bot`.
- **Small decisions in DMs**, answered with one tap from the banner: *"can you review my PR? 🙏"* (a quick
  spot-the-bug for XP) · *"ship it by EOD?"* (start a demo event or decline) · *"can we skip tests just this once"*
  (+speed, −coverage).
- **Your reputation shows in reactions:** more 🚀 when you ship clean, 💀 and "who approved this" when it breaks.
  A free, constant feedback loop.
- **The offline summary is a Squawk catch-up:** "You have 142 unread messages", a short digest of the best ones,
  and the incidents the on-call bot handled.
- **Do Not Disturb** is an upgrade (fewer interruptions, +focus). Funny and actually useful.

**Restraint (Haul lesson `5cfdbb6`, "calmer early toasts")**
- At most 1 banner every ~20 s in calm play. Low-priority chatter goes into the channel without a banner.
- Banners never cover the editor's active hunk or the Prompt button (they sit over the desk strip).
- Chaos is allowed to break this limit on purpose, for incidents and bosses only.
- The writing is short: most messages are ≤ 12 words. ~400 lines of dialogue in V1, triggered by
  state, not by a timer.

### Small details (the texture people remember)
- The desk changes with each act: laptop + ramen → second monitor + plant → mechanical keyboard, a rubber duck, a
  cat that walks across the keyboard (a random 1-in-N event that types `asdfjkl;` into a hunk).
- Coffee cups pile up over a session. The window follows the in-game day (1 day ≈ 6 min), so 3 am pages really are
  dark.
- Commit messages get lazier the less you review: `feat: add login` → `fix` → `wip` → `asdf` → `pls`.
- Every shipped ticket is named and funny (~60 in V1, finite like Haul's mess): "Make the button blue",
  "Make the button *less* blue", "Add dark mode", "Remove dark mode (legal)".
- The perf review quotes your real stats: *"Shipped 42 features. 17 caused incidents. Exceeds expectations."*
- Your git graph is visible: a tiny commit history you can scroll back through.
- A status-bar clock, battery, unread badge. The token meter looks like a real plan-usage bar.

---

## 7. Prestige: the job hop (full system after V1)

**V1 (only what the story needs):**
- **Act 2 → 3 is a story job hop.** It resets $, tools, pipeline automation and the product. It keeps the Skill
  Tree, Practices and Lessons. This gives one taste of "reset and come back stronger".
- The **offer screen** gives a pick-1-of-3 perk: signing bonus (start $), "Bring your dotfiles" (start with
  Auto-commit), or "Senior title" (start with Teraflop Workstation). No currency yet.
- **Build prestige into the engine from day one:** the save tracks `lifetimeArr`, `hops`, and `perks[]`. The
  reset logic is one function (`jobHop(keep)`). V1.1 then becomes content and a shop, not a refactor.
- After the endings: **Endless** (keep playing Sprout, numbers keep going).

**V1.1 (the prestige update):**
- **New Game+ / job hop anytime after the finale.** It pays **Resume** `= floor((lifetime ARR / 1e6)^0.25)` +
  ending bonuses.
- A **Resume shop** of permanent perks, plus late endless sinks like Haul's Overdrive.
- A **company tier** that scales each hop, like Haul's Town Tiers: Startup → Scale-up → Big Tech → "AI Lab",
  with bigger numbers, new junk tickets, and new bug types.
- **Challenges** for bonus Resume: *No-Review Run*, *Tab-complete Only*, *Friday Deploys Only*, *YOLO Forever*.

---

## 8. Pacing targets (checked by `tools/balance-sim.ts`)

| Target | Value |
| --- | --- |
| First purchase | ≤ 5 s, then a buy every ~5-20 s for 3 minutes (Haul ended up at ~1 s and 8 buys in 5 s after "slow start, not a lot of rewards" feedback) |
| Milestone rewards | ~15 early milestones pay a little $ with their toast (first ship, first Eagle Eye, 10 commits, first incident survived...) |
| Buys in the first 10 min | one every 10-45 s |
| **Dead time** | the share of active time with nothing to do (no tokens, empty review queue, no event). Target < 10 %. Haul's "ring empty" metric hit 38 % in one zone before it was tuned. |
| First automation (Auto-commit) | 3-5 min |
| First model jump (Teraflop Toaster) | ~4 min |
| First incident (scripted) | ~12 min |
| Never without an affordable thing | ≤ 90 s while active |
| Golden Prompts | 10-15 % of income |
| Incidents | ≤ 1 per 2-3 min of active play; a pure-LGTM player gets ~3× a careful one |
| Review vs. LGTM | careful and reckless finish within ±15 % of each other (both viable, different feel). Reckless gets more ARR, more incidents and more Lessons; careful gets more XP and a smoother ride. |
| Total V1 | 2.5-3 h; NG+ ~1.5 h |
| Costs | repeatables ×1.12-1.15; tree nodes ×1.6-2.2 per level; tiers ~×3 apart |

**The sim must model a human, not a bot.** Haul's bot played 4.7× faster than a person, and a "fine in sim"
zone (Parking Lot) was a wall for real play (`b7b5998`). The LGTM bot uses human costs from the start: ~0.6 s per
swipe, 1.5-3 s per tap-review, a reaction delay for banners, minigame scores at a B-tier average. Izzy plays the
first 10 minutes on a phone before any balance pass is called done.

The spec's content numbers are first guesses. Haul's zone "mess" ended up 5-13× the original spec. Tickets get a
**size** (hunks needed) that the sim tunes, and the ~60 named story tickets are padded with generated filler
tickets ("Fix flaky test in `ClaimForm.spec.ts`") so the backlog length is a knob, not a rewrite.

**The balance rule that matters most:** smashing LGTM is the fun default and must stay viable. Bugs turn into
*chaos content* (incidents, panicked chat, bug tickets on the board), not a fail state. A pure-LGTM player gets
roughly 3× the incidents, and the minigames and Lessons from them are what keep that playstyle afloat. Reviewing
is a power move that pays in XP and calm. The sim (Careful bot vs. YOLO bot) has to show both finishing within
±15 %, with YOLO ahead early and Careful catching up late.

### First 3 minutes (the hook)
1. 0:00: A black terminal and a blinking cursor. Dana: *"Laptop's set up! Just use the AI 🙂 Ticket #1: make the
   button blue."* A pulsing **Prompt** button.
2. 0:05: Tap. Tab-complete writes 1 line. Swipe LGTM. The commit stamp lands, the ticket is done, you tap
   **Deploy**, the preview button turns blue, and the first users arrive: **+$**.
3. 0:15: The first buy (+1 line per prompt). Tickets #2-#4 are tiny, so a ship every ~15 s.
4. ~1:30: The first bug tell is on screen and the tutorial points at it: "Tap the suspicious line."
   **Eagle Eye! +XP.** The first Skill buy.
5. ~3:00: Priya bounces a PR ("you didn't test this") → the Testing branch opens.
6. ~4:00: **Teraflop Toaster drops.** 5-line hunks and the first parody Benchmark Card. The prompt-stage switcher pill appears, and the first YOLO temptation hits as hunks land bigger...

---

## 9. Screen layout (portrait, one hand)

```
┌───────────────────────────────┐
│ ☾ 3:12am  Act 2 · Mid   $41.2K│  status bar: day clock, level, $
│ [desk scene, product preview] │  small; tap to expand the preview
├───────────────────────────────┤
│  editor: streaming hunks      │  playfield (top ~50 %):
│  ▌+ for (i = 0; i <= n; ...)  │  swipe = LGTM, tap = review
│  ▌+ ...                       │
├───────────────────────────────┤
│ ⬡CI → 👀Rev → ⇄Merge → 🚀Prod │  pipeline conveyor with PR cards
│ Sprint ▓▓▓▓▓░░ 5/8  Tokens ▓░ │  progress + rate limit meter
├───────────────────────────────┤
│ [Prompt]   quick-buy ×3       │  thumb zone
│ Tools · Skills · Practices · #│  tabs (# = chat, with unread badge)
└───────────────────────────────┘
```
Desktop: the same, with Squawk and the upgrade list side by side. Touch targets ≥ 44 px. Easy mode for every
minigame (slower scroll, bigger targets), reduced motion and no red flashing (accessibility).

**The header is two rows from the start** (Haul `a44048a`, `c34ec0e`): row 1 is $ + rate and the Squawk / settings
buttons; row 2 is the act, level, tokens and day clock. **Layout test matrix**, before any UI task is called done:
360×800, 390×844, 390×844 with large text, 700×800, 1280×800, with numbers at `1.23e21` and badges at `99+`.
Haul had three separate overflow/truncation fixes (#13, #17, header) because this matrix came late.

**Juice, with restraint** (Haul `37c48a5` removed shake on every break, white hit flashes, and counter bumps as
"glitchy"): screen shake **only** for incidents and bosses. No per-hunk flashes. The commit stamp, deploy whoosh
and confetti carry the satisfaction. Keyboard clacks get pitch/sample variation and their own volume slider, so
they're cozy and never grating.

---

## 10. Tech

- How it's built: see [`engineering.md`](engineering.md) (TypeScript strict + Vite, a pure deterministic core, a
  DOM editor + canvas fx, versioned saves, performance budgets).
- Content is data-driven: tickets, models, bugs, events, dialogue and upgrades are typed data. Fake code comes
  from TS templates with bug tells injected (§2).
- The balance sim runs the real game core with Careful and YOLO bots (Rule zero, §8).
- Every new system ships with its one-time tip in the same task (Haul needed a "tutorial audit", `0b08123`). The
  first hunk shows a ghost swipe.
- Hosting: a NAS copy (`lgtm.example.com`) + a public GitHub Pages mirror at **`lgtm.onlyadmins.net`**
  (sanitized export like Haul's `publish-public.sh`). Leaderboard and Android wrapper later (reuse Haul's Worker
  and Capacitor kit).

---

## 11. V1 scope

**In:** Acts 1-3 with all their beats, ~60 tickets, 5 Teraflop tiers, 10 bug types, ~150 TS hunk templates, the event
table (minus Launch day polish if time is short), Skill Tree (~45 nodes), Practices (~10), the story job hop with
a pick-1 perk, both endings + Endless, offline catch-up, PWA, sound, ~30 achievements ("Works on My Machine",
"Friday Deployer", "Read the Diff", "Zero-Bug Sprint", "rm -rf Survivor"), and the Careful/YOLO balance sim.

**V1.1:** full prestige (§7: Resume shop, company tiers, challenges).

**Later (V2+):** Act 4 (Staff / Founder: fundraising, hiring humans versus agents), leaderboard (reuse Haul's
Worker pattern), Android build (reuse Haul's Capacitor kit), cosmetic stack themes (Python, Go, Rust), a daily
challenge.

---

## 12. Decisions & open questions

Decided: **LGTM** · the "f\*\*\* it, LGTM" vibe · **mobile-first** · **realistic TypeScript** · prestige in V1.1.
Default chosen: swipe-to-LGTM is the main input, and tap-to-review is a quick spot-the-bug (not a mandatory
minigame on every hunk).

Also decided: chat masked by default (Uncensored toggle) · public at `lgtm.onlyadmins.net` · chat is Squawk, a
Slack-style app with push banners (§6a).

---

## 13. Lessons from Rico's Haul (63 commits, 2026-12-13 → 16)

What Haul's history changed in this spec:

| Haul learned | Evidence | LGTM does it up front |
| --- | --- | --- |
| The opening felt slow and unrewarding | design.md "slow start, tyres a chore"; `13804b3` | first buy ≤ 5 s, milestone cash, tiny first tickets (§8) |
| A pannable upgrade map was confusing | #9 deleted `tree-map.js` | flat lists, affordable first, a next-buy button (§4) |
| Too much juice read as glitchy | `37c48a5` | shake only for incidents and bosses (§9) |
| Random-event rewards were 12× too big | design.md balloons | event rewards are sim knobs with % targets (§5) |
| The spec's content numbers were way off | mess 120 → 1,600 etc. | ticket size and backlog length are knobs (§8) |
| Empty play space killed the fun | "ring empty" 38 % → 1.5 % (#10) | a dead-time metric < 10 % (§8) |
| The bot ≠ a human; a "fine" zone was a wall | `b7b5998`, the 4.7× factor | a human-speed bot + Izzy's phone playtest (§8) |
| Players loved a burst they could control | Treat Jar Rush | Flow State (§5) |
| Zones needed climaxes | Scrap Kings (#16) | act bosses (§5) |
| Boss HP from the wrong power estimate | `9ef2cf4` | bosses follow measured power (§5) |
| Prestige rewarded quitting early | balance.md "Moving early is the best play" | V1.1 Resume is back-loaded to the act/ending |
| Mobile overflow bugs, three times | #13, #17, header | a layout test matrix (§9) |
| A 1,200-line render file, idle DOM churn | #12 | module boundaries + guarded writes (`engineering.md` §2, §9) |
| Tips fell behind new systems | `0b08123` | each feature ships its tip (§10) |
| Saves and slots came late | `ab1c0b0` | a versioned save from day one (`engineering.md` §7) |
| The leaderboard rejected real saves as "implausible" | `e479627` | (V2) loose plausibility checks |
| Late "more to do" layers kept players going: trophies, storms, stats, wardrobe | #19, #20, #24, #25 | V1: basic stats (the perf review needs them). V1.1: **laptop stickers** (rare collectibles with small permanent boosts, Haul's trophies) and desk cosmetics |

Also carry over the process: a numbered task queue in `docs/todo.md`, `balance.md` with sim tables per change, and
deploys that ask first.
