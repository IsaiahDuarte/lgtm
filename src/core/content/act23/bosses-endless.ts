import { lessons, seconds, xp } from "../../units";
import type { BossEventDef } from "./schemas-act23";

/**
 * Three dedicated Endless Mode bosses (V9) rotating after `act3_the_pr` is completed.
 * Each has distinct mechanics, measured-power scaling, copy, and repeatable rewards.
 */
export const ENDLESS_BOSSES = [
  {
    id: "endless_soc2_audit",
    act: 3,
    positionInAct: "mid",
    triggerTicketId: "t3-20-the-pr",
    storyBeatId: "endless_boss_soc2_audit",
    name: "SOC2 Audit",
    subtitle: "External auditors pulled main. Scrub every stray secret and unsigned diff live.",
    durationSec: seconds(50),
    minigameKind: "audit_secret_hunt",
    stages: 6,
    powerScaling: {
      basis: "measured_review_rate",
      targetMultiplier: 1.05,
      minTarget: 6,
      maxTarget: 12,
      excludeManualBursts: true,
      rationale: "Scales audit findings with sustained review throughput without burst gating.",
    },
    rewardIncomeSeconds: seconds(150),
    rewardXp: xp(650),
    rewardLessons: lessons(10),
    guaranteedCollectibleId: "sticker_endless_soc2_certified",
    warningLineId: "sq-boss-act2-audit-warn",
    endlessRepeatable: true,
  },
  {
    id: "endless_the_rewrite",
    act: 3,
    positionInAct: "mid",
    triggerTicketId: "t3-20-the-pr",
    storyBeatId: "endless_boss_the_rewrite",
    name: "The Rewrite",
    subtitle:
      "Megacluster proposed rewriting the core service in Rust mid-sprint. Untangle the conflicts.",
    durationSec: seconds(55),
    minigameKind: "merge_conflict_gauntlet",
    stages: 5,
    powerScaling: {
      basis: "measured_hunks_per_sec",
      targetMultiplier: 0.95,
      minTarget: 10,
      maxTarget: 24,
      excludeManualBursts: true,
      rationale: "Conflict gauntlet scales cleanly to Endless multi-agent throughput.",
    },
    rewardIncomeSeconds: seconds(180),
    rewardXp: xp(800),
    rewardLessons: lessons(12),
    guaranteedCollectibleId: "sticker_endless_rewrite_veteran",
    warningLineId: "sq-boss-act3-launch-warn",
    endlessRepeatable: true,
  },
  {
    id: "endless_agent_deleted_prod",
    act: 3,
    positionInAct: "climax",
    triggerTicketId: "t3-20-the-pr",
    storyBeatId: "endless_boss_agent_deleted_prod",
    name: "Agent Deleted Prod",
    subtitle:
      "An enthusiastic Fixer seat ran DROP DATABASE on primary. Restore backups across 4 stages.",
    durationSec: seconds(60),
    minigameKind: "multi_stage_sev1",
    stages: 4,
    powerScaling: {
      basis: "measured_mttr_sec",
      targetMultiplier: 1.25,
      minTarget: 5,
      maxTarget: 12,
      excludeManualBursts: true,
      rationale: "Multi-stage recovery scales with measured Endless incident MTTR.",
    },
    rewardIncomeSeconds: seconds(210),
    rewardXp: xp(950),
    rewardLessons: lessons(15),
    guaranteedCollectibleId: "sticker_endless_prod_survivor",
    warningLineId: "sq-boss-act2-sev1-warn",
    endlessRepeatable: true,
  },
] as const satisfies readonly BossEventDef[];

/** Derived literal union of all 3 dedicated Endless boss identifiers. */
export type EndlessBossId = (typeof ENDLESS_BOSSES)[number]["id"];

const ENDLESS_BOSS_MAP: ReadonlyMap<string, BossEventDef> = new Map(
  ENDLESS_BOSSES.map((boss) => [boss.id, boss]),
);

/** Returns the BossEventDef for an Endless boss ID, or undefined if unknown. */
export function getEndlessBoss(bossId: string): BossEventDef | undefined {
  return ENDLESS_BOSS_MAP.get(bossId);
}
