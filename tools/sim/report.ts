import type { MetricStats, SimSuiteResult, TargetCheckItem } from "./types";

function fmtRange(stats: MetricStats, unit: string, digits = 1): string {
  if (!Number.isFinite(stats.mean)) return "N/A";
  const mean = stats.mean.toFixed(digits);
  const min = stats.min.toFixed(digits);
  const max = stats.max.toFixed(digits);
  return `${mean}${unit} (${min}–${max}${unit})`;
}

function buildCoreRows(suite: SimSuiteResult): readonly (readonly [string, string, string])[] {
  const c = suite.careful;
  const y = suite.yolo;
  return [
    ["Act 1 completion", fmtRange(c.completionTimeSec, "s"), fmtRange(y.completionTimeSec, "s")],
    ["First purchase", fmtRange(c.firstPurchaseSec, "s"), fmtRange(y.firstPurchaseSec, "s")],
    ["First ship", fmtRange(c.firstShipSec, "s"), fmtRange(y.firstShipSec, "s")],
    ["Early buys (0–3m)", fmtRange(c.earlyBuyCount3m, ""), fmtRange(y.earlyBuyCount3m, "")],
    [
      "Early buy gap (0–3m)",
      fmtRange(c.earlyBuyMedianGapSec, "s"),
      fmtRange(y.earlyBuyMedianGapSec, "s"),
    ],
    [
      "Buy gap (0–10m)",
      fmtRange(c.first10mBuyMedianGapSec, "s"),
      fmtRange(y.first10mBuyMedianGapSec, "s"),
    ],
    ["Max dry spell", fmtRange(c.maxDrySpellSec, "s"), fmtRange(y.maxDrySpellSec, "s")],
    ["Dead time %", fmtRange(c.deadTimePct, "%"), fmtRange(y.deadTimePct, "%")],
  ];
}

function buildEventRows(suite: SimSuiteResult): readonly (readonly [string, string, string])[] {
  const c = suite.careful;
  const y = suite.yolo;
  return [
    [
      "First hunk automation",
      fmtRange(c.firstHunkAutomationSec, "s"),
      fmtRange(y.firstHunkAutomationSec, "s"),
    ],
    ["auto_commit", fmtRange(c.autoCommitSec, "s"), fmtRange(y.autoCommitSec, "s")],
    ["Toaster (quill-chat)", fmtRange(c.quillChatSec, "s"), fmtRange(y.quillChatSec, "s")],
    [
      "Review taps/min (>5m)",
      fmtRange(c.reviewTapsPerMinAfter5m, "/m"),
      fmtRange(y.reviewTapsPerMinAfter5m, "/m"),
    ],
    ["First incident", fmtRange(c.firstIncidentSec, "s"), fmtRange(y.firstIncidentSec, "s")],
    [
      "Golden Prompt share",
      fmtRange(c.goldenPromptIncomeSharePct, "%"),
      fmtRange(y.goldenPromptIncomeSharePct, "%"),
    ],
    ["Incidents (count)", fmtRange(c.incidentCount, ""), fmtRange(y.incidentCount, "")],
    [
      "Incident rate / 120s",
      fmtRange(c.incidentsPer120Sec, "", 2),
      fmtRange(y.incidentsPer120Sec, "", 2),
    ],
    ["Avg incident MTTR", fmtRange(c.avgIncidentMttrSec, "s"), fmtRange(y.avgIncidentMttrSec, "s")],
    ["Swipe LGTM ratio", fmtRange(c.swipeRatio, "", 2), fmtRange(y.swipeRatio, "", 2)],
    ["Total buys", fmtRange(c.totalBuys, ""), fmtRange(y.totalBuys, "")],
  ];
}

/** Formats a crisp markdown summary table of multi-seed metrics for both personalities. */
export function formatSuiteMarkdown(suite: SimSuiteResult): string {
  const rows = [...buildCoreRows(suite), ...buildEventRows(suite)];
  const header = [
    `### Act 1 Human-Speed Sim (variant=${suite.variant}, seeds=[${suite.seeds.join(", ")}], ${String(suite.runtimeMs)}ms)`,
    "",
    "| Metric | Careful (mean / min–max) | YOLO (mean / min–max) |",
    "| --- | --- | --- |",
  ];
  const body = rows.map(([label, cv, yv]) => `| ${label} | ${cv} | ${yv} |`);
  const footer = [
    "",
    `- **Careful vs. YOLO time parity diff:** ${suite.parityDiffPct.toFixed(1)}%`,
    `- **YOLO / Careful incident ratio:** ${suite.yoloToCarefulIncidentRatio.toFixed(2)}x`,
  ];
  return [...header, ...body, ...footer].join("\n");
}

/** Formats a pass/fail markdown checklist of all target checks. */
export function formatTargetCheckMarkdown(checks: readonly TargetCheckItem[]): string {
  const lines = [
    "| Scope | Metric | Target | Actual | Status |",
    "| --- | --- | --- | --- | --- |",
  ];
  for (const item of checks) {
    lines.push(
      `| ${item.scope} | ${item.label} | ${item.expected} | ${item.actual} | ${item.passed ? "PASS" : "FAIL"} |`,
    );
  }
  return lines.join("\n");
}
