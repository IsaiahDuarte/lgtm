import { V1_ACHIEVEMENTS } from "../src/core/content/act23/achievements";
import { ACT_BOSSES } from "../src/core/content/act23/bosses-endings";
import {
  ALL_HUNK_TEMPLATES,
  ALL_MODELS,
  ALL_SQUAWK_LINES,
  ALL_TICKETS,
  ALL_UPGRADES,
} from "../src/core/content/catalog";
import { validateV1Content } from "../src/core/content/validate";

/**
 * CLI entrypoint validating the full unified V1 content catalog across Acts 1-3
 * against engineering.md §5 rules.
 */
export function runContentCheck(): void {
  const errors = validateV1Content({
    requireAct1Completeness: true,
    requireV1Completeness: true,
  });

  if (errors.length > 0) {
    console.error(`[check:content] FAILED with ${String(errors.length)} error(s):`);
    for (const error of errors) {
      console.error(`  - ${error}`);
    }
    process.exitCode = 1;
    return;
  }

  console.log(
    `[check:content] PASS (Full V1 Acts 1-3: ${String(ALL_MODELS.length)} models, ${String(ALL_UPGRADES.length)} upgrades, ${String(ALL_TICKETS.length)} tickets, ${String(ALL_HUNK_TEMPLATES.length)} templates, ${String(ALL_SQUAWK_LINES.length)} Squawk lines, ${String(ACT_BOSSES.length)} bosses, ${String(V1_ACHIEVEMENTS.length)} achievements).`,
  );
}

runContentCheck();
