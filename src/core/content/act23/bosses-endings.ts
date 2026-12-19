import { dollars, lessons, seconds, xp } from "../../units";
import { ENDLESS_BOSSES, getEndlessBoss } from "./bosses-endless";
import type { EndlessBossId } from "./bosses-endless";
import type { BossEventDef, EndingDef, JobHopPerkDef } from "./schemas-act23";

export { ENDLESS_BOSSES, getEndlessBoss };
export type { EndlessBossId };

/**
 * All 6 Act boss climax events across Acts 1-3 (spec-v1.md §5).
 * Every boss scales difficulty from the player's actual measured sustained power
 * (excluding Flow State / Golden Prompt manual bursts — Haul `9ef2cf4` lesson).
 */
export const ACT_BOSSES = [
  {
    id: "act1_quarter_end_demo",
    act: 1,
    positionInAct: "climax",
    triggerTicketId: "t-20-q4-demo-polish",
    storyBeatId: "act1_boss_quarter_end_demo",
    name: "Quarter-end Demo",
    subtitle: "Ship 3 live features while Marcus shares his screen with the board.",
    durationSec: seconds(45),
    minigameKind: "live_demo_sprint",
    stages: 3,
    powerScaling: {
      basis: "measured_hunks_per_sec",
      targetMultiplier: 0.85,
      minTarget: 12,
      maxTarget: 90,
      excludeManualBursts: true,
      rationale: "Scales to 85% of rolling 60s sustained hunk throughput, ignoring Flow/Golden.",
    },
    rewardIncomeSeconds: seconds(60),
    rewardXp: xp(120),
    rewardLessons: lessons(3),
    guaranteedCollectibleId: "sticker_q4_demo_survivor",
    warningLineId: "sq-boss-act1-demo-warn",
  },
  {
    id: "act1_big_migration",
    act: 1,
    positionInAct: "mid",
    triggerTicketId: "t-14-sso-login",
    storyBeatId: "act1_boss_big_migration",
    name: "The Big Migration",
    subtitle: "Resolve a merge conflict gauntlet while every branch touches auth.",
    durationSec: seconds(35),
    minigameKind: "merge_conflict_gauntlet",
    stages: 4,
    powerScaling: {
      basis: "measured_review_rate",
      targetMultiplier: 0.8,
      minTarget: 4,
      maxTarget: 10,
      excludeManualBursts: true,
      rationale: "Conflict count scales gently with measured review speed, capped at 10 hunks.",
    },
    rewardIncomeSeconds: seconds(45),
    rewardXp: xp(90),
    rewardLessons: lessons(2),
    guaranteedCollectibleId: "sticker_git_rebase_hero",
    warningLineId: "sq-boss-act1-migration-warn",
  },
  {
    id: "act2_the_audit",
    act: 2,
    positionInAct: "mid",
    triggerTicketId: "t2-10-the-audit",
    storyBeatId: "act2_boss_audit",
    name: "The Audit",
    subtitle: "Spot and scrub every hardcoded secret before the SOC 2 auditor pulls main.",
    durationSec: seconds(45),
    minigameKind: "audit_secret_hunt",
    stages: 5,
    powerScaling: {
      basis: "measured_review_rate",
      targetMultiplier: 0.9,
      minTarget: 5,
      maxTarget: 8,
      excludeManualBursts: true,
      rationale: "Always at least 5 secrets per spec §5; timer leeway tracks measured scan rate.",
    },
    rewardIncomeSeconds: seconds(75),
    rewardXp: xp(220),
    rewardLessons: lessons(5),
    guaranteedCollectibleId: "sticker_soc2_compliant_ish",
    warningLineId: "sq-boss-act2-audit-warn",
  },
  {
    id: "act2_3am_sev1",
    act: 2,
    positionInAct: "climax",
    triggerTicketId: "t2-19-the-3am-sev1",
    storyBeatId: "act2_boss_sev1",
    name: "The 3 am Sev-1",
    subtitle: "Multi-stage outage: claims-api is returning haikus at 3:12 am.",
    durationSec: seconds(55),
    minigameKind: "multi_stage_sev1",
    stages: 3,
    powerScaling: {
      basis: "measured_mttr_sec",
      targetMultiplier: 1.15,
      minTarget: 3,
      maxTarget: 9,
      excludeManualBursts: true,
      rationale:
        "Stage log density follows player's rolling incident MTTR without requiring bursts.",
    },
    rewardIncomeSeconds: seconds(90),
    rewardXp: xp(320),
    rewardLessons: lessons(8),
    guaranteedCollectibleId: "sticker_3am_haiku_club",
    warningLineId: "sq-boss-act2-sev1-warn",
  },
  {
    id: "act3_launch_day",
    act: 3,
    positionInAct: "mid",
    triggerTicketId: "t3-13-launch-day",
    storyBeatId: "act3_boss_launch_day",
    name: "Launch Day",
    subtitle: "Front page of Hacker Feed: 20x traffic for 45 s. Keep Sprout alive.",
    durationSec: seconds(45),
    minigameKind: "launch_day_traffic",
    stages: 4,
    powerScaling: {
      basis: "measured_server_capacity",
      targetMultiplier: 1.25,
      minTarget: 8,
      maxTarget: 24,
      excludeManualBursts: true,
      rationale: "Surge waves scale from actual installed capacity so autoscale buys matter.",
    },
    rewardIncomeSeconds: seconds(120),
    rewardXp: xp(500),
    rewardLessons: lessons(8),
    guaranteedCollectibleId: "sticker_hacker_feed_frontpage",
    warningLineId: "sq-boss-act3-launch-warn",
  },
  {
    id: "act3_the_pr",
    act: 3,
    positionInAct: "climax",
    triggerTicketId: "t3-20-the-pr",
    storyBeatId: "act3_finale_the_pr",
    name: "The PR",
    subtitle: "10,482 files changed. Everyone is waiting. Click LGTM or review it.",
    durationSec: seconds(60),
    minigameKind: "the_pr_finale",
    stages: 5,
    powerScaling: {
      basis: "measured_review_rate",
      targetMultiplier: 1.8,
      minTarget: 20,
      maxTarget: 30,
      excludeManualBursts: true,
      rationale:
        "Eagle-Eye gauntlet scales across all 5 stages (20-30 reviews) without melting in seconds; LGTM skips straight to chaos.",
    },
    rewardIncomeSeconds: seconds(180),
    rewardXp: xp(1000),
    rewardLessons: lessons(12),
    guaranteedCollectibleId: "sticker_ten_thousand_files",
    warningLineId: "sq-boss-act3-the-pr-warn",
    endlessRepeatable: false,
  },
] as const satisfies readonly BossEventDef[];

/** Derived literal union of all 6 Act boss identifiers. */
export type ActBossId = (typeof ACT_BOSSES)[number]["id"];

/** Pick-1-of-3 Act 2 -> 3 job-hop offer perks when joining Sprout (spec-v1.md §7). */
export const JOB_HOP_PERKS = [
  {
    id: "signing_bonus",
    name: "Signing Bonus",
    summary:
      "Start Act 3 with $25,000 budget, full pipeline, Teraflop Workstation & Resume Multiplier.",
    flavorLine: "Series A signing check plus your full automation rig from day one.",
    effect: { kind: "starting_dollars", amount: dollars(25000) },
  },
  {
    id: "bring_your_dotfiles",
    name: "Bring Your Dotfiles",
    summary:
      "Carry full pipeline, Teraflop Workstation, Merge Queue Lv2, Fast Stream Lv5 & Resume Multiplier.",
    flavorLine: "Same aliases, faster streams, full CI/CD, much healthier company.",
    effect: { kind: "starting_upgrade", upgradeId: "merge_queue" },
  },
  {
    id: "senior_title",
    name: "Senior Title",
    summary:
      "Start Act 3 with Teraflop Workstation, full pipeline, $15K, Fast Stream Lv4 & Resume Multiplier.",
    flavorLine:
      "They gave you a bigger laptop, an enterprise API key, and a signing check on day one.",
    effect: { kind: "starting_model", modelId: "quill-agent" },
  },
] as const satisfies readonly JobHopPerkDef[];

/** Derived literal union of Act 2 -> 3 job-hop perk identifiers. */
export type JobHopPerkId = (typeof JOB_HOP_PERKS)[number]["id"];

/** Both V1 story endings triggered by the final decision on The PR (spec-v1.md §6). */
export const GAME_ENDINGS = [
  {
    id: "ending_lgtm_chaos",
    choiceKind: "lgtm_blind",
    title: "LGTM",
    tagline: "Fire, sirens, 47 alerts... and then it actually worked?",
    summary:
      "You approved 10,482 files without reading a single diff. Every alert fired at once, pagerbell melted, and somehow Sprout hit #1 on the App Store anyway.",
    epilogueLineIds: [
      "sq-end-chaos-01-approve",
      "sq-end-chaos-02-pager",
      "sq-end-chaos-03-priya",
      "sq-end-chaos-04-theo",
      "sq-end-chaos-05-worked",
      "sq-end-chaos-06-quill",
    ],
    unlocksEndless: true,
    unlocksNewGamePlus: true,
    v2HookLineId: "sq-end-v2-hook-priya",
  },
  {
    id: "ending_review_true",
    choiceKind: "review_gauntlet",
    title: "Thanks for Reading It",
    tagline: "You caught every last bug. You're the Priya now.",
    summary:
      "You scrolled through the monster diff, caught the Megacluster's worst bugs live, and shipped a spotless launch. Theo finally reads his diffs, and even Teraflop is grateful.",
    epilogueLineIds: [
      "sq-end-true-01-open",
      "sq-end-true-02-gauntlet",
      "sq-end-true-03-clean",
      "sq-end-true-04-theo",
      "sq-end-true-05-priya",
      "sq-end-true-06-quill",
    ],
    unlocksEndless: true,
    unlocksNewGamePlus: true,
    v2HookLineId: "sq-end-v2-hook-priya",
  },
] as const satisfies readonly EndingDef[];

const BOSS_MAP: ReadonlyMap<string, BossEventDef> = new Map(
  [...ACT_BOSSES, ...ENDLESS_BOSSES].map((boss) => [boss.id, boss]),
);
const PERK_MAP: ReadonlyMap<string, JobHopPerkDef> = new Map(
  JOB_HOP_PERKS.map((perk) => [perk.id, perk]),
);
const ENDING_MAP: ReadonlyMap<string, EndingDef> = new Map(
  GAME_ENDINGS.map((ending) => [ending.id, ending]),
);

/** Returns the BossEventDef for a given boss ID, or undefined if unknown. */
export function getActBoss(bossId: string): BossEventDef | undefined {
  return BOSS_MAP.get(bossId);
}

/** Returns the JobHopPerkDef for a given perk ID, or undefined if unknown. */
export function getJobHopPerk(perkId: string): JobHopPerkDef | undefined {
  return PERK_MAP.get(perkId);
}

/** Returns the EndingDef for a given ending ID, or undefined if unknown. */
export function getGameEnding(endingId: string): EndingDef | undefined {
  return ENDING_MAP.get(endingId);
}
