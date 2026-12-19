import type { PersonalityAggregate, SimSuiteResult, TargetCheckItem } from "./types";

/** Authoritative V9 Act 1 pacing & automation targets mirrored in docs/targets.md and docs/balance.md. */
export const ACT1_TARGETS = {
  firstPurchaseMaxSec: 5.0,
  earlyBuyMinCount3m: 4,
  earlyBuyGapMinSec: 3.0,
  earlyBuyGapMaxSec: 20.0,
  first10mBuyGapMinSec: 4.5,
  first10mBuyGapMaxSec: 45.0,
  maxDrySpellSec: 90.0,
  deadTimeMaxPct: 10.0,
  firstHunkAutomationMaxSec: 240,
  quillChatMinSec: 90,
  quillChatMaxSec: 330,
  carefulReviewTapsPerMinAfter5mMax: 35.0,
  goldenPromptShareMinPct: 10.0,
  goldenPromptShareMaxPct: 20.0,
  incidentRateMaxPer120Sec: 1.0,
  yoloToCarefulIncidentMinRatio: 2.0,
  yoloToCarefulIncidentMaxRatio: 4.0,
  completionTimeMinSec: 600,
  completionTimeMaxSec: 1200,
  parityMaxDiffPct: 15.0,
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

function rangeCheck(
  scope: TargetCheckItem["scope"],
  suffix: string,
  label: string,
  value: number,
  min: number,
  max: number,
  unit: "s" | "%",
): TargetCheckItem {
  const actual = unit === "%" ? fmtPct(value) : fmtSec(value);
  return {
    id: `${scope}_${suffix}`,
    label,
    scope,
    expected: `${String(min)}-${String(max)}${unit}`,
    actual,
    passed: inRange(value, min, max),
  };
}

function checkOpening(agg: PersonalityAggregate): readonly TargetCheckItem[] {
  const p = agg.personality;
  const t = ACT1_TARGETS;
  const maxFirst = agg.firstPurchaseSec.max;
  return [
    {
      id: `${p}_complete`,
      label: "Act 1 completed (all seeds)",
      scope: p,
      expected: "20/20 tickets",
      actual: agg.allCompleted ? "20/20 all seeds" : "INCOMPLETE",
      passed: agg.allCompleted,
    },
    {
      id: `${p}_first_buy`,
      label: "First purchase (mean / max)",
      scope: p,
      expected: `<= ${String(t.firstPurchaseMaxSec)}s`,
      actual: `${fmtSec(agg.firstPurchaseSec.mean)} (max ${fmtSec(maxFirst)})`,
      passed: Number.isFinite(maxFirst) && maxFirst <= t.firstPurchaseMaxSec,
    },
    {
      id: `${p}_early_buy_count`,
      label: "Early buys in first 3 min",
      scope: p,
      expected: `>= ${String(t.earlyBuyMinCount3m)}`,
      actual: agg.earlyBuyCount3m.mean.toFixed(1),
      passed: agg.earlyBuyCount3m.mean >= t.earlyBuyMinCount3m,
    },
  ];
}

function checkCadence(agg: PersonalityAggregate): readonly TargetCheckItem[] {
  const p = agg.personality;
  const t = ACT1_TARGETS;
  return [
    rangeCheck(
      p,
      "early_buy_gap",
      "Early buy median gap (0-3m)",
      agg.earlyBuyMedianGapSec.mean,
      t.earlyBuyGapMinSec,
      t.earlyBuyGapMaxSec,
      "s",
    ),
    rangeCheck(
      p,
      "10m_buy_gap",
      "First 10 min buy median gap",
      agg.first10mBuyMedianGapSec.mean,
      t.first10mBuyGapMinSec,
      t.first10mBuyGapMaxSec,
      "s",
    ),
  ];
}

function checkDeadTimeAndDrySpell(agg: PersonalityAggregate): readonly TargetCheckItem[] {
  const p = agg.personality;
  const t = ACT1_TARGETS;
  const dry = agg.maxDrySpellSec.mean;
  const dead = agg.deadTimePct.mean;
  return [
    {
      id: `${p}_dry_spell`,
      label: "Max dry spell (no affordable)",
      scope: p,
      expected: `<= ${String(t.maxDrySpellSec)}s`,
      actual: fmtSec(dry),
      passed: Number.isFinite(dry) && dry <= t.maxDrySpellSec,
    },
    {
      id: `${p}_dead_time`,
      label: "Dead time share",
      scope: p,
      expected: `< ${String(t.deadTimeMaxPct)}%`,
      actual: fmtPct(dead),
      passed: Number.isFinite(dead) && dead < t.deadTimeMaxPct,
    },
  ];
}

function checkCarefulReviewTaps(agg: PersonalityAggregate): readonly TargetCheckItem[] {
  if (agg.personality !== "careful") return [];
  const t = ACT1_TARGETS;
  const taps = agg.reviewTapsPerMinAfter5m.mean;
  return [
    {
      id: "careful_review_taps_after_5m",
      label: "Careful review taps/min after min 5",
      scope: "careful",
      expected: `<= ${String(t.carefulReviewTapsPerMinAfter5mMax)}/min`,
      actual: `${taps.toFixed(1)}/min (max ${agg.reviewTapsPerMinAfter5m.max.toFixed(1)})`,
      passed: Number.isFinite(taps) && taps <= t.carefulReviewTapsPerMinAfter5mMax,
    },
  ];
}

function checkUnlockBeats(agg: PersonalityAggregate): readonly TargetCheckItem[] {
  const p = agg.personality;
  const t = ACT1_TARGETS;
  const maxAuto = agg.firstHunkAutomationSec.max;
  const n = String(agg.runs.length);
  const incSeeds = agg.runs.filter((r) => r.incidentCount >= 1).length;
  return [
    {
      id: `${p}_first_hunk_auto`,
      label: "First hunk-loop automation",
      scope: p,
      expected: `<= ${String(t.firstHunkAutomationMaxSec)}s`,
      actual: `${fmtSec(agg.firstHunkAutomationSec.mean)} (max ${fmtSec(maxAuto)})`,
      passed: Number.isFinite(maxAuto) && maxAuto <= t.firstHunkAutomationMaxSec,
    },
    rangeCheck(
      p,
      "quill_chat",
      "First model jump (Toaster)",
      agg.quillChatSec.mean,
      t.quillChatMinSec,
      t.quillChatMaxSec,
      "s",
    ),
    {
      id: `${p}_act1_incident_all_seeds`,
      label: "Act 1 incident before promotion (all seeds)",
      scope: p,
      expected: `>= 1 on ${n}/${n} seeds`,
      actual: `${String(incSeeds)}/${n} seeds (1st@${fmtSec(agg.firstIncidentSec.mean)})`,
      passed: agg.allHadAct1Incident && agg.runs.length > 0,
    },
    ...checkCarefulReviewTaps(agg),
  ];
}

function checkEventsAndCompletion(agg: PersonalityAggregate): readonly TargetCheckItem[] {
  const p = agg.personality;
  const t = ACT1_TARGETS;
  const rate = agg.incidentsPer120Sec.mean;
  return [
    rangeCheck(
      p,
      "golden_prompt_share",
      "Golden Prompt income share",
      agg.goldenPromptIncomeSharePct.mean,
      t.goldenPromptShareMinPct,
      t.goldenPromptShareMaxPct,
      "%",
    ),
    {
      id: `${p}_incident_rate`,
      label: "Incident rate (per 120s active)",
      scope: p,
      expected: `<= ${t.incidentRateMaxPer120Sec.toFixed(1)}`,
      actual: rate.toFixed(2),
      passed: Number.isFinite(rate) && rate <= t.incidentRateMaxPer120Sec,
    },
    rangeCheck(
      p,
      "completion_time",
      "Act 1 completion time",
      agg.completionTimeSec.mean,
      t.completionTimeMinSec,
      t.completionTimeMaxSec,
      "s",
    ),
  ];
}

function checkPersonalityAll(agg: PersonalityAggregate): readonly TargetCheckItem[] {
  return [
    ...checkOpening(agg),
    ...checkCadence(agg),
    ...checkDeadTimeAndDrySpell(agg),
    ...checkUnlockBeats(agg),
    ...checkEventsAndCompletion(agg),
  ];
}

/** Evaluates every Act 1 target in docs/targets.md against a multi-seed simulation suite. */
export function evaluateSuiteTargets(suite: SimSuiteResult): readonly TargetCheckItem[] {
  const t = ACT1_TARGETS;
  const crossItems: readonly TargetCheckItem[] = [
    {
      id: "cross_incident_ratio",
      label: "YOLO / Careful incident ratio",
      scope: "cross",
      expected: `${t.yoloToCarefulIncidentMinRatio.toFixed(1)}x-${t.yoloToCarefulIncidentMaxRatio.toFixed(1)}x`,
      actual: `${suite.yoloToCarefulIncidentRatio.toFixed(2)}x (${suite.yolo.incidentCount.mean.toFixed(1)} vs ${suite.careful.incidentCount.mean.toFixed(1)})`,
      passed: inRange(
        suite.yoloToCarefulIncidentRatio,
        t.yoloToCarefulIncidentMinRatio,
        t.yoloToCarefulIncidentMaxRatio,
      ),
    },
    {
      id: "cross_parity",
      label: "Careful vs. YOLO time parity",
      scope: "cross",
      expected: `<= ${String(t.parityMaxDiffPct)}%`,
      actual: fmtPct(suite.parityDiffPct),
      passed: Number.isFinite(suite.parityDiffPct) && suite.parityDiffPct <= t.parityMaxDiffPct,
    },
  ];
  return [...checkPersonalityAll(suite.careful), ...checkPersonalityAll(suite.yolo), ...crossItems];
}
