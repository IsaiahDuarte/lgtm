import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { formatCampaignSuiteMarkdown } from "./sim/campaign-report";
import { runCampaignSuiteWithFinals } from "./sim/campaign-runner";
import { evaluateCampaignTargets } from "./sim/campaign-targets";
import { CAMPAIGN_TICK_DT_SEC, HOLDOUT_SIM_SEEDS } from "./sim/campaign-types";
import { runEndlessSuite, runEndlessSuiteFromFinals } from "./sim/endless-runner";
import { evaluateEndlessTargets } from "./sim/endless-targets";
import { formatSuiteMarkdown, formatTargetCheckMarkdown } from "./sim/report";
import { runMultiSeedSuite } from "./sim/runner";
import { evaluateSuiteTargets } from "./sim/targets";
import { DEFAULT_SIM_SEEDS } from "./sim/types";

function parseSeedsFromEnv(): readonly number[] {
  if (process.env["HOLDOUT"] === "1") return HOLDOUT_SIM_SEEDS;
  const raw = process.env["SEEDS"];
  if (raw === undefined || raw.trim().length === 0) return DEFAULT_SIM_SEEDS;
  const parsed = raw
    .split(",")
    .map((part) => Number.parseInt(part.trim(), 10))
    .filter((num) => Number.isFinite(num));
  return parsed.length > 0 ? parsed : DEFAULT_SIM_SEEDS;
}

function parseCampaignDtFromEnv(): number {
  const raw = process.env["CAMPAIGN_DT"];
  if (raw === undefined || raw.trim().length === 0) return CAMPAIGN_TICK_DT_SEC;
  const parsed = Number.parseFloat(raw.trim());
  return Number.isFinite(parsed) && parsed > 0 ? parsed : CAMPAIGN_TICK_DT_SEC;
}

function runAct1Report(seeds: readonly number[], variant: string): void {
  const suite = runMultiSeedSuite(seeds, variant);
  const checks = evaluateSuiteTargets(suite);
  const passCount = checks.filter((item) => item.passed).length;

  console.log(formatSuiteMarkdown(suite));
  console.log("");
  console.log(formatTargetCheckMarkdown(checks));
  console.log("");
  console.log(
    `[balance-sim:act1] variant=${variant} passed=${String(passCount)}/${String(checks.length)} runtime=${String(suite.runtimeMs)}ms`,
  );
}

function runCampaignReport(
  seeds: readonly number[],
  variant: string,
  includeEndless: boolean,
): void {
  const dtSec = parseCampaignDtFromEnv();
  const run = runCampaignSuiteWithFinals(seeds, variant, { dtSec });
  const checks = evaluateCampaignTargets(run.suite);
  const passCount = checks.filter((item) => item.passed).length;

  console.log(formatCampaignSuiteMarkdown(run.suite));
  console.log("");
  console.log(formatTargetCheckMarkdown(checks));
  console.log("");
  console.log(
    `[balance-sim:v1] variant=${variant} dt=${String(dtSec)}s passed=${String(passCount)}/${String(checks.length)} runtime=${String(run.suite.runtimeMs)}ms`,
  );
  if (!includeEndless) return;
  console.log("");
  const endless = runEndlessSuiteFromFinals(run.yoloFinals, `${variant}-endless`);
  const endChecks = evaluateEndlessTargets(endless);
  const endPass = endChecks.filter((item) => item.passed).length;
  console.log(formatTargetCheckMarkdown(endChecks));
  console.log(
    `[balance-sim:endless] variant=${variant} passed=${String(endPass)}/${String(endChecks.length)} runtime=${String(endless.runtimeMs)}ms`,
  );
}

/** Runs Act 1, Full V1 3-act, and/or Endless V9 human-speed simulator and prints markdown metrics. */
export function runBalanceSimCli(): void {
  const variant = process.env["VARIANT"] ?? "baseline";
  const mode = (process.env["MODE"] ?? "all").toLowerCase();
  const seeds = parseSeedsFromEnv();

  if (mode === "act1" || mode === "all") {
    runAct1Report(seeds, variant);
  }
  if (mode === "campaign" || mode === "all") {
    if (mode === "all") console.log("");
    runCampaignReport(seeds, variant, mode === "all");
  }
  if (mode === "endless") {
    const endless = runEndlessSuite(seeds, `${variant}-endless`);
    const endChecks = evaluateEndlessTargets(endless);
    const endPass = endChecks.filter((item) => item.passed).length;
    console.log(formatTargetCheckMarkdown(endChecks));
    console.log(
      `[balance-sim:endless] variant=${variant} passed=${String(endPass)}/${String(endChecks.length)} runtime=${String(endless.runtimeMs)}ms`,
    );
  }
}

const isDirectEntry =
  process.argv[1] !== undefined &&
  resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));

if (isDirectEntry) {
  runBalanceSimCli();
}
