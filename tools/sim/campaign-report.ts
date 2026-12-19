import type { CampaignSuiteResult } from "./campaign-types";
import type { MetricStats } from "./types";

function fmtRange(stats: MetricStats, unit: string, digits = 1): string {
  if (!Number.isFinite(stats.mean)) return "N/A";
  const mean = stats.mean.toFixed(digits);
  const min = stats.min.toFixed(digits);
  const max = stats.max.toFixed(digits);
  return `${mean}${unit} (${min}–${max}${unit})`;
}

function fmtMinRange(stats: MetricStats): string {
  if (!Number.isFinite(stats.mean)) return "N/A";
  const meanMin = (stats.mean / 60).toFixed(1);
  return `${fmtRange(stats, "s")} [${meanMin}m]`;
}

function buildTimingRows(
  suite: CampaignSuiteResult,
): readonly (readonly [string, string, string])[] {
  const c = suite.careful;
  const y = suite.yolo;
  const n = String(suite.seeds.length);
  return [
    [
      "Completed / Reached Act 2",
      `${String(c.runs.filter((r) => r.completedCampaign).length)}/${n} (Act2: ${String(c.runs.filter((r) => r.reachedAct2).length)}/${n})`,
      `${String(y.runs.filter((r) => r.completedCampaign).length)}/${n} (Act2: ${String(y.runs.filter((r) => r.reachedAct2).length)}/${n})`,
    ],
    ["Act 1 duration (to promo)", fmtMinRange(c.act1DurationSec), fmtMinRange(y.act1DurationSec)],
    ["Act 2 duration (to hop)", fmtMinRange(c.act2DurationSec), fmtMinRange(y.act2DurationSec)],
    ["Act 3 duration (to ending)", fmtMinRange(c.act3DurationSec), fmtMinRange(y.act3DurationSec)],
    ["Total V1 campaign time", fmtMinRange(c.totalCampaignSec), fmtMinRange(y.totalCampaignSec)],
    ["Act 2 dead time %", fmtRange(c.act2DeadTimePct, "%"), fmtRange(y.act2DeadTimePct, "%")],
    ["Act 3 dead time %", fmtRange(c.act3DeadTimePct, "%"), fmtRange(y.act3DeadTimePct, "%")],
  ];
}

function buildOrgAndEndingRows(
  suite: CampaignSuiteResult,
): readonly (readonly [string, string, string])[] {
  const c = suite.careful;
  const y = suite.yolo;
  return [
    [
      "Era 3 escalations / min",
      fmtRange(c.act3EscalationsPerMin, "/m", 2),
      fmtRange(y.act3EscalationsPerMin, "/m", 2),
    ],
    [
      "YOLO hunks accepted",
      fmtRange(c.yoloHunksAccepted, "", 0),
      `${fmtRange(y.yoloHunksAccepted, "", 0)} (Act2@${fmtRange(y.yoloUnlockAct2Sec, "s", 0)})`,
    ],
    [
      "Bosses defeated / fails",
      `${c.allBossesDefeated ? "ALL" : "MISS"} (fails=${String(c.totalBossFailures)})`,
      `${y.allBossesDefeated ? "ALL" : "MISS"} (fails=${String(y.totalBossFailures)})`,
    ],
    [
      "Ending matched",
      c.allExpectedEndingsMatched ? "ending_review_true" : "MISMATCH",
      y.allExpectedEndingsMatched ? "ending_lgtm_chaos" : "MISMATCH",
    ],
  ];
}

function buildHealthRows(
  suite: CampaignSuiteResult,
): readonly (readonly [string, string, string])[] {
  const c = suite.careful;
  const y = suite.yolo;
  return [
    [
      "Act 2 max dry spell",
      fmtRange(c.act2MaxDrySpellSec, "s"),
      fmtRange(y.act2MaxDrySpellSec, "s"),
    ],
    [
      "Act 3 max dry spell",
      fmtRange(c.act3MaxDrySpellSec, "s"),
      fmtRange(y.act3MaxDrySpellSec, "s"),
    ],
    ["Act 2 buys", fmtRange(c.act2Buys, ""), fmtRange(y.act2Buys, "")],
    ["Act 3 buys", fmtRange(c.act3Buys, ""), fmtRange(y.act3Buys, "")],
    ["Total incidents", fmtRange(c.totalIncidents, ""), fmtRange(y.totalIncidents, "")],
    ...buildOrgAndEndingRows(suite),
  ];
}

/** Formats a markdown summary table of Full V1 3-act campaign metrics for Careful and YOLO bots. */
export function formatCampaignSuiteMarkdown(suite: CampaignSuiteResult): string {
  const rows = [...buildTimingRows(suite), ...buildHealthRows(suite)];
  const header = [
    `### Full V1 3-Act Human-Speed Sim (variant=${suite.variant}, dt=${String(suite.dtSec)}s, seeds=[${suite.seeds.join(", ")}], ${String(suite.runtimeMs)}ms)`,
    "",
    "| Metric | Careful (mean / min–max) | YOLO (mean / min–max) |",
    "| --- | --- | --- |",
  ];
  const body = rows.map(([label, cv, yv]) => `| ${label} | ${cv} | ${yv} |`);
  const footer = [
    "",
    `- **Total campaign parity diff:** ${suite.totalParityDiffPct.toFixed(1)}% (Act 2: ${suite.act2ParityDiffPct.toFixed(1)}%, Act 3: ${suite.act3ParityDiffPct.toFixed(1)}%)`,
    `- **Full V1 YOLO / Careful incident ratio:** ${suite.yoloToCarefulIncidentRatio.toFixed(2)}x`,
  ];
  return [...header, ...body, ...footer].join("\n");
}
