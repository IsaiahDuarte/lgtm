import { ACT1_HUNK_TEMPLATES } from "../src/core/content/hunks";
import { ACT1_SQUAWK_LINES } from "../src/core/content/dialogue";
import { ACT1_TICKETS } from "../src/core/content/tickets";
import { validateContent } from "../src/core/content/validate";

/**
 * CLI entrypoint validating src/core/content/ tables against engineering.md §5 rules.
 * Automatically enforces full Act 1 completeness once multi-ticket creative content lands.
 */
export function runContentCheck(): void {
  const ticketCount: number = ACT1_TICKETS.length;
  const requireAct1Completeness = ticketCount > 1;
  const errors = validateContent({ requireAct1Completeness });

  if (errors.length > 0) {
    console.error(`[check:content] FAILED with ${String(errors.length)} error(s):`);
    for (const error of errors) {
      console.error(`  - ${error}`);
    }
    process.exitCode = 1;
    return;
  }

  const mode = requireAct1Completeness
    ? "full Act 1 completeness"
    : "schema & ref checks (placeholder mode)";
  console.log(
    `[check:content] PASS (${mode}: ${String(ACT1_TICKETS.length)} tickets, ${String(ACT1_HUNK_TEMPLATES.length)} templates, ${String(ACT1_SQUAWK_LINES.length)} Squawk lines).`,
  );
}

runContentCheck();
