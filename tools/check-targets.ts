import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { formatTargetCheckMarkdown } from "./sim/report";
import { runMultiSeedSuite } from "./sim/runner";
import { evaluateSuiteTargets } from "./sim/targets";
import { DEFAULT_SIM_SEEDS } from "./sim/types";

/** Runs the Act 1 Careful + YOLO balance gate against docs/targets.md ranges. */
export function runTargetCheck(): boolean {
  const suite = runMultiSeedSuite(DEFAULT_SIM_SEEDS, "targets-gate");
  const checks = evaluateSuiteTargets(suite);
  const failures = checks.filter((item) => !item.passed);

  console.log(formatTargetCheckMarkdown(checks));
  if (failures.length === 0) {
    console.log(
      `[check:targets] PASS (${String(checks.length)}/${String(checks.length)} Act 1 targets in range, runtime=${String(suite.runtimeMs)}ms)`,
    );
    return true;
  }

  console.error(
    `[check:targets] FAIL (${String(failures.length)}/${String(checks.length)} targets out of range, runtime=${String(suite.runtimeMs)}ms):`,
  );
  for (const item of failures) {
    console.error(
      `  - [${item.scope}] ${item.label}: expected ${item.expected}, got ${item.actual}`,
    );
  }
  return false;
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
