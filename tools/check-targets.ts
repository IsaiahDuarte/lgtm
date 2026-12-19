import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { runCampaignSuiteWithFinals } from "./sim/campaign-runner";
import { evaluateCampaignTargets } from "./sim/campaign-targets";
import { runEndlessSuiteFromFinals } from "./sim/endless-runner";
import { evaluateEndlessTargets } from "./sim/endless-targets";
import { formatTargetCheckMarkdown } from "./sim/report";
import { runMultiSeedSuite } from "./sim/runner";
import { evaluateSuiteTargets } from "./sim/targets";
import { DEFAULT_SIM_SEEDS } from "./sim/types";
import type { TargetCheckItem } from "./sim/types";

function reportGateSection(
  sectionLabel: string,
  checks: readonly TargetCheckItem[],
  runtimeMs: number,
): boolean {
  const failures = checks.filter((item) => !item.passed);
  console.log(formatTargetCheckMarkdown(checks));
  if (failures.length === 0) {
    console.log(
      `[check:targets:${sectionLabel}] PASS (${String(checks.length)}/${String(checks.length)} targets in range, runtime=${String(runtimeMs)}ms)`,
    );
    return true;
  }
  console.error(
    `[check:targets:${sectionLabel}] FAIL (${String(failures.length)}/${String(checks.length)} targets out of range, runtime=${String(runtimeMs)}ms):`,
  );
  for (const item of failures) {
    console.error(
      `  - [${item.scope}] ${item.label}: expected ${item.expected}, got ${item.actual}`,
    );
  }
  return false;
}

/** Runs Act 1 (29), Full V1 3-Act (30), and Endless V9 (3) balance gates against docs/targets.md. */
export function runTargetCheck(): boolean {
  const startedMs = Date.now();
  const act1Suite = runMultiSeedSuite(DEFAULT_SIM_SEEDS, "targets-gate-act1");
  const act1Checks = evaluateSuiteTargets(act1Suite);
  const act1Ok = reportGateSection("act1", act1Checks, act1Suite.runtimeMs);

  console.log("");
  const campaignRun = runCampaignSuiteWithFinals(DEFAULT_SIM_SEEDS, "targets-gate-v1");
  const campaignChecks = evaluateCampaignTargets(campaignRun.suite);
  const campaignOk = reportGateSection("v1", campaignChecks, campaignRun.suite.runtimeMs);

  console.log("");
  const endlessSuite = runEndlessSuiteFromFinals(campaignRun.yoloFinals, "targets-gate-endless");
  const endlessChecks = evaluateEndlessTargets(endlessSuite);
  const endlessOk = reportGateSection("endless", endlessChecks, endlessSuite.runtimeMs);

  const allChecks = [...act1Checks, ...campaignChecks, ...endlessChecks];
  const totalPass = allChecks.filter((item) => item.passed).length;
  const totalMs = Date.now() - startedMs;
  const ok = act1Ok && campaignOk && endlessOk;
  console.log(
    `[check:targets] ${ok ? "PASS" : "FAIL"} (${String(totalPass)}/${String(allChecks.length)} total Act 1 + Full V1 + Endless targets, runtime=${String(totalMs)}ms)`,
  );
  return ok;
}

const isDirectEntry =
  process.argv[1] !== undefined &&
  resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));

if (isDirectEntry) {
  const ok = runTargetCheck();
  if (!ok) {
    process.exitCode = 1;
  }
}
