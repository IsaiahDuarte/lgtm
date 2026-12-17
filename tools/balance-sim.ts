import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { formatSuiteMarkdown, formatTargetCheckMarkdown } from "./sim/report";
import { runMultiSeedSuite } from "./sim/runner";
import { evaluateSuiteTargets } from "./sim/targets";
import { DEFAULT_SIM_SEEDS } from "./sim/types";

function parseSeedsFromEnv(): readonly number[] {
  const raw = process.env["SEEDS"];
  if (raw === undefined || raw.trim().length === 0) return DEFAULT_SIM_SEEDS;
  const parsed = raw
    .split(",")
    .map((part) => Number.parseInt(part.trim(), 10))
    .filter((num) => Number.isFinite(num));
  return parsed.length > 0 ? parsed : DEFAULT_SIM_SEEDS;
}

/** Runs the Act 1 human-speed Careful + YOLO simulator and prints markdown metrics + target status. */
export function runBalanceSimCli(): void {
  const variant = process.env["VARIANT"] ?? "baseline";
  const seeds = parseSeedsFromEnv();
  const suite = runMultiSeedSuite(seeds, variant);
  const checks = evaluateSuiteTargets(suite);
  const passCount = checks.filter((item) => item.passed).length;

  console.log(formatSuiteMarkdown(suite));
  console.log("");
  console.log(formatTargetCheckMarkdown(checks));
  console.log("");
  console.log(
    `[balance-sim] variant=${variant} passed=${String(passCount)}/${String(checks.length)} runtime=${String(suite.runtimeMs)}ms`,
  );
}

const isDirectEntry =
  process.argv[1] !== undefined &&
  resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));

if (isDirectEntry) {
  runBalanceSimCli();
}
