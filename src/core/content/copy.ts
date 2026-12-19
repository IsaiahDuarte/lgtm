import type { Act1MilestoneId } from "./milestones";
import type { MilestoneCopyDef, UpgradeCopyDef } from "./schemas";
import type { Act1UpgradeId } from "./upgrades";

/**
 * Act 1 upgrade card copy (spec-v1.md §4).
 * Rule: `name` <= 2 words, `effectText` <= 6 words, humor lives only in `flavorLine`.
 * Numeric effects use `{{effect}}` so Phase 2 sim retuning never drifts copy.
 */
export const ACT1_UPGRADE_COPY = {
  context_boost: {
    name: "Context Boost",
    effectText: "+{{effect}} diff line, bigger LGTM pay",
    flavorLine: "Paste the whole file into the prompt. All of it.",
  },
  plus_plan: {
    name: "Plus Plan",
    effectText: "+{{effect}} token cap",
    flavorLine: "Expensed under office supplies.",
  },
  fast_stream: {
    name: "Fast Stream",
    effectText: "+{{effect}}% stream speed",
    flavorLine: "Green lines scroll faster than anyone can read them. Perfect.",
  },
  more_servers: {
    name: "More Servers",
    effectText: "Holds +{{effect}} more users safely",
    flavorLine: "Vertical scaling solves everything until Tuesday.",
  },
  prompt_latch: {
    name: "Prompt Latch",
    effectText: "Tap to hold Prompt hands-free",
    flavorLine: "A sticky latch for your thumb. Unlatches cleanly when tokens run dry.",
  },
  auto_commit: {
    name: "Auto-commit",
    effectText: "Commits land automatically",
    flavorLine: "A git hook that stamps faster than your thumb.",
  },
  pair_agent_lite: {
    name: "Rubber Duck",
    effectText: "Auto-approves 18% boilerplate; misses escape",
    flavorLine: "Nods thoughtfully at boilerplate diffs. Never notices the bug.",
  },
  pro_plan: {
    name: "Pro Plan",
    effectText: "+{{effect}}% faster prompt fuel refill",
    flavorLine: "Rate limits are now more of a suggestion.",
  },
  dnd_mode: {
    name: "Focus Filter",
    effectText: "+{{effect}}% Flow fill, mutes bots",
    flavorLine: "Status: 🎧 heads down. Bots muted. (Dana will DM anyway.)",
  },
  quill_chat: {
    name: "Teraflop Toaster",
    effectText: "Bigger hunks, faster streaming",
    flavorLine: "Teraflop Labs' entry-level model. Agrees with everything you say.",
  },
  ci_pipeline: {
    name: "CI Pipeline",
    effectText: "Runs tests on every PR",
    flavorLine: "Little green checkmarks. So many little green checkmarks.",
  },
  auto_merge: {
    name: "Auto-merge",
    effectText: "Merges green PRs automatically",
    flavorLine: "Approved by CI, merged by nobody.",
  },
  auto_deploy: {
    name: "Auto-deploy",
    effectText: "Deploys merged PRs automatically",
    flavorLine: "Continuous delivery. Continuous adrenaline.",
  },
  review_speed: {
    name: "Speed Reading",
    effectText: "+1 line/tap, +{{effect}}% scan speed",
    flavorLine: "Your eyes skip straight to the diff. And the bug.",
  },
  bigger_hunks: {
    name: "Bigger Hunks",
    effectText: "+{{effect}} diff line, bigger LGTM pay",
    flavorLine: "Ask for the whole component in one shot.",
  },
  unit_tests: {
    name: "Unit Tests",
    effectText: "+{{effect}}% bugs caught by CI",
    flavorLine: "Priya almost smiled during standup.",
  },
  prompt_efficiency: {
    name: "Tight Prompts",
    effectText: "-{{effect}}% fuel spent per prompt",
    flavorLine: "Stopped saying please to the model. It's fine. It's fine.",
  },
  skim_accuracy: {
    name: "Sharp Skim",
    effectText: "Batch Skim +{{effect}}% accuracy",
    flavorLine: "Hold Review Queue 1.2s to clear boilerplate hunks in one sweep.",
  },
  coffee_pot: {
    name: "Coffee Pot",
    effectText: "+{{effect}}% faster Flow meter charge",
    flavorLine: "Brewed strong enough to pass strict mode.",
  },
  clear_spec: {
    name: "Clear Spec",
    effectText: "-{{effect}}% bugs in AI diffs",
    flavorLine: "Two bullet points beat three paragraphs of vibes.",
  },
  eagle_eye: {
    name: "Eagle Eye",
    effectText: "+{{effect}}% XP per caught bug",
    flavorLine: "Spotted the off-by-one before the coffee kicked in.",
  },
  flaky_retry: {
    name: "Flaky Retry",
    effectText: "Auto-retries flaky CI checks",
    flavorLine: "Rerun until green. The ancient ritual.",
  },
  deep_focus: {
    name: "Deep Focus",
    effectText: "+{{effect}}s Flow duration",
    flavorLine: "Noise-canceling headphones. Squawk on mute. Briefly, a god.",
  },
  bug_sense: {
    name: "Bug Sense",
    effectText: "Suspicious lines glow faintly",
    flavorLine: "Something about line four feels off.",
  },
  tdd_habit: {
    name: "TDD",
    effectText: "CI catches unfinished stubs",
    flavorLine: "Write the failing test first. Ship in peace.",
  },
  linter: {
    name: "Linter",
    effectText: "Catches missing awaits pre-merge",
    flavorLine: "no-floating-promises: the red squiggle that saves Fridays.",
  },
  postmortem_template: {
    name: "Postmortem Template",
    effectText: "+{{effect}}% Lessons per incident",
    flavorLine: "Blameless. Mostly. Section 4 is about you.",
  },
  type_check: {
    name: "Type Check",
    effectText: "Catches bad imports, nulls, casts",
    flavorLine: "strict: true. The compiler finally gets a vote.",
  },
  secret_scanner: {
    name: "Secret Scanner",
    effectText: "Blocks hardcoded secrets pre-merge",
    flavorLine: "hunter2 will never see production again.",
  },
  coverage_gate: {
    name: "Coverage Gate",
    effectText: "Blocks PRs that delete tests",
    flavorLine: "Green CI can no longer hide deleted assertions.",
  },
} as const satisfies Readonly<Record<Act1UpgradeId, UpgradeCopyDef>>;

/** Act 1 milestone toast copy (spec-v1.md §8: early milestones pay a little $ with their toast). */
export const ACT1_MILESTONE_COPY = {
  m_first_commit: { title: "First Commit", toastText: "ka-chunk. You're a contributor now." },
  m_first_ship: { title: "Shipped It", toastText: "The button is blue. Users noticed." },
  m_first_upgrade: { title: "Tooling Up", toastText: "First upgrade. Expensed, obviously." },
  m_first_eagle_eye: { title: "Eagle Eye", toastText: "You read the diff. Priya felt it." },
  m_ten_commits: {
    title: "Commit Streak",
    toastText: "Ten commits. The git graph has a shape now.",
  },
  m_first_ci_catch: { title: "Saved by CI", toastText: "A test caught it before prod did." },
  m_quill_chat_unlocked: {
    title: "Teraflop Toaster",
    toastText: "Bigger hunks, faster. What could go wrong?",
  },
  m_five_tickets: {
    title: "Sprint Momentum",
    toastText: "Five tickets shipped. Dana updated the OKR.",
  },
  m_first_flow: { title: "In the Zone", toastText: "Flow State. Squawk can wait." },
  m_first_golden_prompt: { title: "Golden Prompt", toastText: "Ten seconds of perfect vibes." },
  m_hundred_users: { title: "100 Users", toastText: "Adjusters actually use this thing." },
  m_first_incident: {
    title: "First Page",
    toastText: "You broke prod and fixed it. Rite of passage.",
  },
  m_ten_tickets: { title: "Double Digits", toastText: "Ten tickets. The backlog flinched." },
  m_five_hundred_users: { title: "500 Users", toastText: "Half of Bluefin logs in daily." },
  m_fifteen_tickets: {
    title: "Backlog Crusher",
    toastText: "Fifteen tickets. Marcus said your name.",
  },
  m_twenty_tickets: { title: "Act 1 Complete", toastText: "Twenty tickets. Perf review incoming." },
} as const satisfies Readonly<Record<Act1MilestoneId, MilestoneCopyDef>>;
