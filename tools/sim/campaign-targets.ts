import type { CampaignPersonalityAggregate, CampaignSuiteResult } from "./campaign-types";
import type { TargetCheckItem } from "./types";

/** Authoritative V9 Full 3-act pacing & org stability targets (docs/targets.md & docs/balance.md). */
export const V1_CAMPAIGN_TARGETS = {
  act1DurationMinSec: 600,
  act1DurationMaxSec: 1200,
  act2DurationMinSec: 600,
  act2DurationMaxSec: 1500,
  act3DurationMinSec: 1200,
  act3DurationMaxSec: 2280,
  totalCampaignMinSec: 2580,
  totalCampaignMaxSec: 5100,
  totalParityMaxDiffPct: 15.0,
  yoloToCarefulIncidentMinRatio: 2.0,
  yoloToCarefulIncidentMaxRatio: 6.0,
  act2DeadTimeMaxPct: 10.0,
  act3DeadTimeMaxPct: 10.0,
  act2MaxDrySpellSec: 90.0,
  act3MaxDrySpellSec: 90.0,
  act2MinBuys: 12,
  act3MinBuys: 25,
  yoloMinHunksAcceptedPerSeed: 100,
  era3EscalationsMinPerMin: 2.0,
  era3EscalationsMaxPerMin: 5.0,
} as const;

function inRange(value: number, min: number, max: number): boolean {
  return Number.isFinite(value) && value >= min && value <= max;
}

function fmtSec(value: number): string {
  return Number.isFinite(value) ? `${value.toFixed(1)}s` : "N/A";
}

function fmtPct(value: number): string {
  return Number.isFinite(value) ? `${value.toFixed(1)}%` : "N/A";
}

function checkProgressionGates(agg: CampaignPersonalityAggregate): readonly TargetCheckItem[] {
  const p = agg.personality;
  const n = String(agg.runs.length);
  const completedCount = agg.runs.filter((r) => r.completedCampaign).length;
  const act2Count = agg.runs.filter((r) => r.reachedAct2).length;
  const layoffCount = agg.runs.filter((r) => r.layoffsTriggered).length;
  const hopCount = agg.runs.filter((r) => r.jobHopped).length;
  return [
    {
      id: `v1_${p}_completed`,
      label: "V1 campaign completed (zero softlocks)",
      scope: p,
      expected: `${n}/${n} seeds`,
      actual: `${String(completedCount)}/${n} seeds`,
      passed: agg.allCompleted,
    },
    {
      id: `v1_${p}_act2_promo`,
      label: "Act 1 -> Act 2 promotion reached",
      scope: p,
      expected: `${n}/${n} seeds`,
      actual: `${String(act2Count)}/${n} seeds`,
      passed: agg.allReachedAct2,
    },
    {
      id: `v1_${p}_layoffs_and_hop`,
      label: "Act 2 layoffs + Job Hop to Act 3",
      scope: p,
      expected: `${n}/${n} seeds`,
      actual: `layoffs=${String(layoffCount)}/${n}, hop=${String(hopCount)}/${n}`,
      passed: agg.allLayoffsTriggered && agg.allJobHopped,
    },
  ];
}

function checkBossesAndEndings(agg: CampaignPersonalityAggregate): readonly TargetCheckItem[] {
  const p = agg.personality;
  const n = String(agg.runs.length);
  const bossCount = agg.runs.filter((r) => r.allRequiredBossesDefeated).length;
  const endingCount = agg.runs.filter((r) => r.expectedEndingMatched).length;
  return [
    {
      id: `v1_${p}_bosses`,
      label: "All Act 2-3 bosses defeated (steady human play)",
      scope: p,
      expected: "4/4 bosses all seeds, 0 fails",
      actual: `${String(bossCount)}/${n} seeds, fails=${String(agg.totalBossFailures)}`,
      passed: agg.allBossesDefeated && agg.totalBossFailures === 0,
    },
    {
      id: `v1_${p}_ending`,
      label: "Expected V1 ending reached",
      scope: p,
      expected: p === "careful" ? "ending_review_true" : "ending_lgtm_chaos",
      actual: `${String(endingCount)}/${n} matched`,
      passed: agg.allExpectedEndingsMatched,
    },
  ];
}

function durationItem(
  id: string,
  label: string,
  scope: "careful" | "yolo",
  value: number,
  minSec: number,
  maxSec: number,
): TargetCheckItem {
  return {
    id,
    label,
    scope,
    expected: `${String(minSec)}-${String(maxSec)}s`,
    actual: fmtSec(value),
    passed: inRange(value, minSec, maxSec),
  };
}

function checkPacingDurations(agg: CampaignPersonalityAggregate): readonly TargetCheckItem[] {
  const p = agg.personality;
  const t = V1_CAMPAIGN_TARGETS;
  return [
    durationItem(
      `v1_${p}_act1_duration`,
      "Act 1 duration to promotion (10-20 min)",
      p,
      agg.act1DurationSec.mean,
      t.act1DurationMinSec,
      t.act1DurationMaxSec,
    ),
    durationItem(
      `v1_${p}_act2_duration`,
      "Act 2 duration (10-25 min)",
      p,
      agg.act2DurationSec.mean,
      t.act2DurationMinSec,
      t.act2DurationMaxSec,
    ),
    durationItem(
      `v1_${p}_act3_duration`,
      "Act 3 duration (20-38 min)",
      p,
      agg.act3DurationSec.mean,
      t.act3DurationMinSec,
      t.act3DurationMaxSec,
    ),
    durationItem(
      `v1_${p}_total_duration`,
      "Total V1 campaign time (43-85 min)",
      p,
      agg.totalCampaignSec.mean,
      t.totalCampaignMinSec,
      t.totalCampaignMaxSec,
    ),
  ];
}

function checkLateDeadTime(agg: CampaignPersonalityAggregate): readonly TargetCheckItem[] {
  const p = agg.personality;
  const t = V1_CAMPAIGN_TARGETS;
  const act2Dead = agg.act2DeadTimePct.mean;
  const act3Dead = agg.act3DeadTimePct.mean;
  return [
    {
      id: `v1_${p}_act2_dead_time`,
      label: "Act 2 dead time share",
      scope: p,
      expected: `< ${String(t.act2DeadTimeMaxPct)}%`,
      actual: fmtPct(act2Dead),
      passed: Number.isFinite(act2Dead) && act2Dead < t.act2DeadTimeMaxPct,
    },
    {
      id: `v1_${p}_act3_dead_time`,
      label: "Act 3 dead time share",
      scope: p,
      expected: `< ${String(t.act3DeadTimeMaxPct)}%`,
      actual: fmtPct(act3Dead),
      passed: Number.isFinite(act3Dead) && act3Dead < t.act3DeadTimeMaxPct,
    },
  ];
}

function checkLateDrySpells(agg: CampaignPersonalityAggregate): readonly TargetCheckItem[] {
  const p = agg.personality;
  const t = V1_CAMPAIGN_TARGETS;
  const d2 = agg.act2MaxDrySpellSec.mean;
  const d3 = agg.act3MaxDrySpellSec.mean;
  return [
    {
      id: `v1_${p}_act2_dry_spell`,
      label: "Act 2 max dry spell & buy cadence",
      scope: p,
      expected: `<= ${String(t.act2MaxDrySpellSec)}s, >= ${String(t.act2MinBuys)} buys`,
      actual: `${fmtSec(d2)}, ${agg.act2Buys.mean.toFixed(1)} buys`,
      passed:
        Number.isFinite(d2) && d2 <= t.act2MaxDrySpellSec && agg.act2Buys.mean >= t.act2MinBuys,
    },
    {
      id: `v1_${p}_act3_dry_spell`,
      label: "Act 3 max dry spell & buy cadence",
      scope: p,
      expected: `<= ${String(t.act3MaxDrySpellSec)}s, >= ${String(t.act3MinBuys)} buys`,
      actual: `${fmtSec(d3)}, ${agg.act3Buys.mean.toFixed(1)} buys`,
      passed:
        Number.isFinite(d3) && d3 <= t.act3MaxDrySpellSec && agg.act3Buys.mean >= t.act3MinBuys,
    },
  ];
}

function checkCampaignPersonality(agg: CampaignPersonalityAggregate): readonly TargetCheckItem[] {
  return [
    ...checkProgressionGates(agg),
    ...checkBossesAndEndings(agg),
    ...checkPacingDurations(agg),
    ...checkLateDeadTime(agg),
    ...checkLateDrySpells(agg),
  ];
}

function checkEra3Escalations(agg: CampaignPersonalityAggregate): TargetCheckItem {
  const t = V1_CAMPAIGN_TARGETS;
  const mean = agg.act3EscalationsPerMin.mean;
  return {
    id: "v1_careful_era3_escalations",
    label: "Era 3 escalations cadence (active band)",
    scope: "careful",
    expected: `${t.era3EscalationsMinPerMin.toFixed(1)}-${t.era3EscalationsMaxPerMin.toFixed(1)}/min`,
    actual: `${mean.toFixed(2)}/min (${agg.act3EscalationsPerMin.min.toFixed(2)}-${agg.act3EscalationsPerMin.max.toFixed(2)})`,
    passed: inRange(mean, t.era3EscalationsMinPerMin, t.era3EscalationsMaxPerMin),
  };
}

function checkYoloModeActive(agg: CampaignPersonalityAggregate): TargetCheckItem {
  const minRequired = V1_CAMPAIGN_TARGETS.yoloMinHunksAcceptedPerSeed;
  const activeCount = agg.runs.filter((r) => r.yoloHunksAccepted >= minRequired).length;
  const unlock = Number.isFinite(agg.yoloUnlockAct2Sec.mean)
    ? `, Act2 unlock@${agg.yoloUnlockAct2Sec.mean.toFixed(0)}s`
    : ", Act2 unlock=NONE";
  return {
    id: "v1_yolo_mode_active",
    label: "YOLO Mode unlocked & active (all seeds)",
    scope: "yolo",
    expected: `>= ${String(minRequired)} YOLO hunks/seed`,
    actual: `${String(activeCount)}/${String(agg.runs.length)} seeds (mean ${agg.yoloHunksAccepted.mean.toFixed(0)}${unlock})`,
    passed: activeCount === agg.runs.length && agg.runs.length > 0,
  };
}

/** Evaluates all Full V1 3-act campaign targets in docs/targets.md against a campaign suite. */
export function evaluateCampaignTargets(suite: CampaignSuiteResult): readonly TargetCheckItem[] {
  const t = V1_CAMPAIGN_TARGETS;
  const crossChecks: readonly TargetCheckItem[] = [
    checkEra3Escalations(suite.careful),
    checkYoloModeActive(suite.yolo),
    {
      id: "v1_cross_incident_ratio",
      label: "Full V1 YOLO / Careful incident ratio",
      scope: "cross",
      expected: `${t.yoloToCarefulIncidentMinRatio.toFixed(1)}x-${t.yoloToCarefulIncidentMaxRatio.toFixed(1)}x`,
      actual: `${suite.yoloToCarefulIncidentRatio.toFixed(2)}x (${suite.yolo.totalIncidents.mean.toFixed(1)} vs ${suite.careful.totalIncidents.mean.toFixed(1)})`,
      passed: inRange(
        suite.yoloToCarefulIncidentRatio,
        t.yoloToCarefulIncidentMinRatio,
        t.yoloToCarefulIncidentMaxRatio,
      ),
    },
    {
      id: "v1_cross_total_parity",
      label: "Full V1 Careful vs. YOLO total time parity",
      scope: "cross",
      expected: `<= ${String(t.totalParityMaxDiffPct)}%`,
      actual: fmtPct(suite.totalParityDiffPct),
      passed:
        Number.isFinite(suite.totalParityDiffPct) &&
        suite.totalParityDiffPct <= t.totalParityMaxDiffPct,
    },
  ];
  return [
    ...checkCampaignPersonality(suite.careful),
    ...checkCampaignPersonality(suite.yolo),
    ...crossChecks,
  ];
}
