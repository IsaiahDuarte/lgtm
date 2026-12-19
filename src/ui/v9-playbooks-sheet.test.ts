import { describe, expect, it } from "vitest";
import { PLAYBOOK_LIST, TICKET_RISK_CLASS_LIST } from "../core/content/v9/playbooks";
import { formatPlaybookReadout } from "./v9-playbooks-sheet";

describe("formatPlaybookReadout", () => {
  it("formats speed, token multiplier, and reviewer count for every risk × playbook pair", () => {
    for (const risk of TICKET_RISK_CLASS_LIST) {
      for (const pb of PLAYBOOK_LIST) {
        const line = formatPlaybookReadout(risk.id, pb.id);
        expect(line).toContain(risk.label);
        expect(line).toContain(pb.name);
        expect(line).toContain("speed");
        expect(line).toContain("tokens");
      }
    }
  });

  it("uses singular/plural reviewer phrasing and zero-reviewer skip copy", () => {
    expect(formatPlaybookReadout("boilerplate", "ship_it")).toContain("skips agent review");
    expect(formatPlaybookReadout("risky", "gatekeeper")).toContain("1 reviewer");
    expect(formatPlaybookReadout("migration", "two_key")).toContain("2 reviewers");
  });
});
