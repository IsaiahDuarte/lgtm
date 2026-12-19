import type { EndlessSuiteResult } from "./endless-runner";
import type { TargetCheckItem } from "./types";

/** Authoritative V9 Endless Org target thresholds (docs/targets.md). */
export const V9_ENDLESS_TARGETS = {
  minUniqueFillerTemplatesPer10m: 8,
  maxSTierSharePct: 90.0,
  minResolutionsForSpreadCheck: 1,
  minOkrsCompletedPer10m: 2,
} as const;

function checkIncidentTierSpread(suite: EndlessSuiteResult): TargetCheckItem {
  const t = V9_ENDLESS_TARGETS;
  const pooledSTierPct =
    suite.totalResolutions > 0
      ? ((suite.totalResolutions - suite.totalNonSTierResolutions) / suite.totalResolutions) * 100
      : Number.NaN;
  const passed =
    suite.totalResolutions >= t.minResolutionsForSpreadCheck &&
    suite.totalNonSTierResolutions >= 1 &&
    pooledSTierPct <= t.maxSTierSharePct;
  return {
    id: "v9_endless_incident_tier_spread",
    label: "Endless incident MTTR spread (not 100% S-tier)",
    scope: "cross",
    expected: `<= ${t.maxSTierSharePct.toFixed(0)}% S-tier, >= 1 non-S`,
    actual:
      suite.totalResolutions > 0
        ? `${pooledSTierPct.toFixed(1)}% S-tier (${String(suite.totalNonSTierResolutions)}/${String(suite.totalResolutions)} non-S)`
        : "0 incidents resolved",
    passed,
  };
}

/** Evaluates V9 Endless Org targets (filler variety >= 8 / 10m & non-trivial incident tier spread). */
export function evaluateEndlessTargets(suite: EndlessSuiteResult): readonly TargetCheckItem[] {
  const t = V9_ENDLESS_TARGETS;
  const n = String(suite.seeds.length);
  const varietyPassCount = suite.runs.filter(
    (r) => r.uniqueFillerTemplates >= t.minUniqueFillerTemplatesPer10m,
  ).length;
  const avgOkrs =
    suite.runs.length > 0
      ? suite.runs.reduce((acc, r) => acc + r.okrsCompleted, 0) / suite.runs.length
      : 0;
  return [
    {
      id: "v9_endless_filler_variety",
      label: "Endless filler variety (unique templates / 10m)",
      scope: "cross",
      expected: `>= ${String(t.minUniqueFillerTemplatesPer10m)} all seeds`,
      actual: `${suite.uniqueFillerTemplates.mean.toFixed(1)} (${String(varietyPassCount)}/${n} seeds, min ${suite.uniqueFillerTemplates.min.toFixed(0)})`,
      passed: suite.allSeedsMetVariety && suite.runs.length > 0,
    },
    checkIncidentTierSpread(suite),
    {
      id: "v9_endless_okr_quarters",
      label: "Endless Quarterly OKRs completed (/ 10m)",
      scope: "cross",
      expected: `>= ${String(t.minOkrsCompletedPer10m)}/10m`,
      actual: `${avgOkrs.toFixed(1)}/10m`,
      passed: avgOkrs >= t.minOkrsCompletedPer10m,
    },
  ];
}
