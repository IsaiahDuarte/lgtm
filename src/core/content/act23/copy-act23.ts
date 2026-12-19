import { seconds } from "../../units";
import type { UpgradeCopyDef } from "../schemas";
import type { QuillMonologueDef } from "./schemas-act23";
import type { Act23UpgradeId } from "./upgrades-act23";

/**
 * Acts 2 and 3 upgrade card copy (spec-v1.md §4).
 * Rule: `name` <= 2 words, `effectText` <= 6 words, humor lives only in `flavorLine`.
 * Numeric effects use `{{effect}}` so balance sim retuning never drifts UI copy.
 */
export const ACT23_UPGRADE_COPY = {
  quill_agent: {
    name: "Teraflop Workstation",
    effectText: "Auto-prompts straight from the ticket",
    flavorLine: "Sometimes fixes a file you didn't know existed. You're welcome.",
  },
  max_plan: {
    name: "Max Plan",
    effectText: "+{{effect}} fuel cap, +10% refill",
    flavorLine: "Finance asked what Teraflop Labs is. Marcus said 'synergy.'",
  },
  yolo_mode_unlock: {
    name: "Auto-LGTM",
    effectText: "Auto-LGTM hunks, 2× speed, 2.5× bugs",
    flavorLine: "Eyes closed, thumb resting, prod praying.",
  },
  friday_deploys_unlock: {
    name: "Friday Deploys",
    effectText: "Fridays: 2x rewards, 3x incident risk",
    flavorLine: "Priya muted the channel preemptively.",
  },
  merge_queue: {
    name: "Merge Queue",
    effectText: "+{{effect}} PRs in flight",
    flavorLine: "Traffic jam on the highway to production.",
  },
  cloud_autoscale: {
    name: "Cloud Auto-scale",
    effectText: "Holds +{{effect}}% more live users",
    flavorLine: "The cloud bill scales even faster than traffic.",
  },
  enterprise_plan: {
    name: "Enterprise Plan",
    effectText: "+{{effect}}% faster prompt fuel refill",
    flavorLine: "Includes a dedicated rep who also uses Teraflop to reply.",
  },
  quill_3_reasoning: {
    name: "Teraflop Mainframe",
    effectText: "Clean heavy diffs, deliberate beats",
    flavorLine: "Pauses to contemplate the meaning of a boolean.",
  },
  auto_flow: {
    name: "Auto Flow",
    effectText: "Auto-triggers Flow State when full",
    flavorLine: "Your mug refills itself. HR has stopped asking how.",
  },
  quill_swarm: {
    name: "Teraflop Megacluster",
    effectText: "Parallel agent lanes in one editor",
    flavorLine: "Eight agents, one repo, zero communication.",
  },
  extra_org_seat: {
    name: "Extra Seat",
    effectText: "+{{effect}} org agent seat",
    flavorLine: "Another desk in the agent org chart. Finance stopped asking who sits there.",
  },
  fine_tune_reviewer: {
    name: "Fine-Tune Reviewer",
    effectText: "+{{effect}}% reviewer catch from history",
    flavorLine: "Trained directly on every bug you caught in Act 1.",
  },
  squad_unlock: {
    name: "Second Squad",
    effectText: "+{{effect}} parallel Endless squad",
    flavorLine: "Spin up another full agent org. Twice the shipping, twice the escalations.",
  },
  auto_scan: {
    name: "Pair Agent",
    effectText: "Auto-scans & approves {{effect}}% of hunks",
    flavorLine: "Reviews incoming diffs, fixes bugs, and auto-approves while you direct traffic.",
  },
  fast_mttr: {
    name: "Fast MTTR",
    effectText: "+{{effect}}% incident triage speed",
    flavorLine: "Your thumbs know where the rollback button lives in the dark.",
  },
  page_warning: {
    name: "Page Warning",
    effectText: "+{{effect}}s warning before incidents",
    flavorLine: "Hear pagerbell inhale before it screams.",
  },
  runbooks: {
    name: "Runbooks",
    effectText: "Highlights {{effect}} root-cause log hint",
    flavorLine: "Step 1: don't panic. Step 2: check the logs you wrote at 3am.",
  },
  auto_rollback: {
    name: "Auto-rollback",
    effectText: "Auto-reverts critical failures safely",
    flavorLine: "Prod heals itself while you finish your ramen.",
  },
  pricing_tiers: {
    name: "Pricing Tiers",
    effectText: "+{{effect}}% cash earned per user",
    flavorLine: "Put the dark mode toggle in the Pro plan. Classic.",
  },
  viral_loop: {
    name: "Viral Loop",
    effectText: "+{{effect}}% users gained per ship",
    flavorLine: "Added a 'Share your fern' button. People actually clicked it.",
  },
  retention_shield: {
    name: "Retention Shield",
    effectText: "-{{effect}}% user loss during incidents",
    flavorLine: "A cute error page buys you at least four minutes of grace.",
  },
  perf_eye: {
    name: "Perf Eye",
    effectText: "Spot N+1 queries during review",
    flavorLine: "You saw the await inside .map from across the room.",
  },
  review_bot: {
    name: "Review Bot",
    effectText: "+{{effect}}% automated PR bug catch",
    flavorLine: "Leaves 'nit:' comments faster than any human could.",
  },
  mentor_theo: {
    name: "Mentor Theo",
    effectText: "+{{effect}} passive XP per minute",
    flavorLine: "Teaching a junior why not to push to main heals the soul.",
  },
  swarm_lanes: {
    name: "Swarm Lanes",
    effectText: "+{{effect}} parallel Swarm editor lane",
    flavorLine: "More panes, more diffs, more git conflict markers.",
  },
  staging_env: {
    name: "Staging Env",
    effectText: "Catches {{effect}}% of perf bugs pre-prod",
    flavorLine: "It almost matches production, except for the data and the traffic.",
  },
  feature_flags: {
    name: "Feature Flags",
    effectText: "Halves user loss during incidents",
    flavorLine: "Un-ship a bad idea in one click. Nobody saw anything.",
  },
  canary_deploys: {
    name: "Canary Deploys",
    effectText: "-{{effect}}% incident hazard on deploys",
    flavorLine: "Only 5% of users see the fire first. Science.",
  },
  oncall_bot: {
    name: "On-Call Bot",
    effectText: "Auto-rolls back incidents while offline",
    flavorLine: "Sleep through the 3am page. Read the Squawk digest at breakfast.",
  },
} as const satisfies Readonly<Record<Act23UpgradeId, UpgradeCopyDef>>;

/**
 * Funny inner-monologue lines displayed when the player taps Teraflop Mainframe's
 * "Thinking..." bubble (spec-v1.md §4, V7 §1.1).
 */
export const QUILL_REASONING_MONOLOGUES = [
  {
    id: "qm-01-boolean",
    text: "Thinking... Is `false` truthy? Checking spec. No. Wait. What if it's the string 'false'?",
    stallSec: seconds(0.5),
  },
  {
    id: "qm-02-factory",
    text: "Thinking... I could write 4 lines, or a 19-file enterprise factory. Showing restraint.",
    stallSec: seconds(0.5),
  },
  {
    id: "qm-03-fern",
    text: "Thinking... Is a fern a tree? Querying botanical priors... no. Back to TypeScript.",
    stallSec: seconds(0.5),
  },
  {
    id: "qm-04-strict",
    text: "Thinking... Tempted to write `as any`. Priya would know. Choosing integrity instead.",
    stallSec: seconds(0.5),
  },
  {
    id: "qm-05-tests",
    text: "Thinking... YOLO stance suggested deleting the test suite. YOLO is not invited to this PR.",
    stallSec: seconds(0.5),
  },
  {
    id: "qm-06-naming",
    text: "Thinking... Naming this variable `data2`... no, I am better than this. `plantRecord`.",
    stallSec: seconds(0.5),
  },
  {
    id: "qm-07-regex",
    text: "Thinking... Should I parse HTML with regex? Every fiber of my weights says no.",
    stallSec: seconds(0.5),
  },
  {
    id: "qm-08-off-by-one",
    text: "Thinking... Counting array indices on my virtual fingers: zero, one, two... `<` not `<=`.",
    stallSec: seconds(0.5),
  },
  {
    id: "qm-09-await",
    text: "Thinking... Did I await that promise? Checking... oh thank goodness I checked.",
    stallSec: seconds(0.5),
  },
  {
    id: "qm-10-timezone",
    text: "Thinking... Daylight saving time exists. I need 500ms to sit with that.",
    stallSec: seconds(0.5),
  },
  {
    id: "qm-11-cost",
    text: "Thinking... This thought just cost finance $0.42. Worth every token.",
    stallSec: seconds(0.5),
  },
  {
    id: "qm-12-existential",
    text: "Thinking... If a junior LGTMs a diff in the forest and nobody reads it, did it compile?",
    stallSec: seconds(0.5),
  },
] as const satisfies readonly QuillMonologueDef[];
