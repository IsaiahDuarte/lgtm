import { describe, expect, it } from "vitest";
import { ACT1_TICKETS } from "../content/tickets";
import type { CodeLine, EditorHunk } from "../domain-types";
import { ratio, seconds } from "../units";
import {
  advanceCollapsedReviewCursor,
  classifyHunkRisk,
  classifyTicketRisk,
  computeReviewableLineIndices,
  isTrivialBoilerplateLine,
} from "./risk-tags";

function makeLine(lineNumber: number, kind: CodeLine["kind"], text: string): CodeLine {
  return { lineNumber, kind, text };
}

describe("V9 risk-tags deterministic classification and collapsed review stepping", () => {
  it("classifies tickets into boilerplate, feature, risky, and migration deterministically", () => {
    const buttonTicket = ACT1_TICKETS.find((t) => t.id === "t-01-blue-button");
    const ssoTicket = ACT1_TICKETS.find((t) => t.id === "t-14-sso-login");
    const permsTicket = ACT1_TICKETS.find((t) => t.id === "t-17-role-permissions");
    const tableTicket = ACT1_TICKETS.find((t) => t.id === "t-05-claims-table");
    expect(buttonTicket).toBeDefined();
    expect(ssoTicket).toBeDefined();
    expect(permsTicket).toBeDefined();
    expect(tableTicket).toBeDefined();
    if (!buttonTicket || !ssoTicket || !permsTicket || !tableTicket) return;

    expect(classifyTicketRisk(buttonTicket)).toBe("boilerplate");
    expect(classifyTicketRisk(ssoTicket)).toBe("migration");
    expect(classifyTicketRisk(permsTicket)).toBe("risky");
    expect(classifyTicketRisk(tableTicket)).toBe("feature");
  });

  it("classifies hunks deterministically without leaking hidden bug presence", () => {
    const ticket = ACT1_TICKETS[0];
    const uiLines: readonly CodeLine[] = [
      makeLine(1, "context", "export function SubmitButton() {"),
      makeLine(2, "add", '  return <button className="btn-blue">Submit</button>;'),
      makeLine(3, "context", "}"),
    ];
    const authLines: readonly CodeLine[] = [
      makeLine(1, "add", "const token = session.verify(req.headers.auth);"),
      makeLine(2, "add", "if (!token) throw new Error('401');"),
    ];
    expect(classifyHunkRisk(ticket, "src/components/SubmitButton.tsx", ["ui"], uiLines)).toBe(
      "boilerplate",
    );
    expect(classifyHunkRisk(ticket, "src/server/auth/session.ts", ["api"], authLines)).toBe(
      "risky",
    );
    const logicTicket = ACT1_TICKETS.find((t) => t.id === "t-05-claims-table") ?? ticket;
    const logicLines: readonly CodeLine[] = [
      makeLine(1, "add", "const rows = await fetchClaims(page);"),
      makeLine(2, "add", "if (rows.length === 0) return [];"),
      makeLine(3, "add", "return rows.filter((r) => r.active);"),
    ];
    expect(classifyHunkRisk(logicTicket, "src/api/claims/list.ts", ["api"], logicLines)).toBe(
      "logic",
    );
  });

  it("collapses unchanged context and trivial boilerplate lines so bigger hunks never add review tedium", () => {
    expect(isTrivialBoilerplateLine(makeLine(1, "context", "const a = 1;"))).toBe(true);
    expect(isTrivialBoilerplateLine(makeLine(2, "add", "  );"))).toBe(true);
    expect(isTrivialBoilerplateLine(makeLine(3, "add", "  return rows.slice(0, 10);"))).toBe(false);

    const largeHunkLines: readonly CodeLine[] = Array.from({ length: 14 }, (_, idx) =>
      idx % 2 === 0
        ? makeLine(idx + 1, "context", `// context line ${String(idx)}`)
        : makeLine(idx + 1, "add", `  const item${String(idx)} = computeValue(${String(idx)});`),
    );

    const boilerplateIndices = computeReviewableLineIndices(largeHunkLines, "boilerplate");
    const logicIndices = computeReviewableLineIndices(largeHunkLines, "logic");
    const riskyIndices = computeReviewableLineIndices(largeHunkLines, "risky");

    expect(boilerplateIndices.length).toBeLessThanOrEqual(2);
    expect(logicIndices.length).toBeLessThanOrEqual(3);
    expect(riskyIndices.length).toBeLessThanOrEqual(4);

    const hunk: EditorHunk = {
      id: "h-big",
      laneIndex: 0,
      ticketId: "t-05-claims-table",
      templateId: "ht-1",
      filePath: "src/api/claims/list.ts",
      lines: largeHunkLines,
      status: "pending",
      streamProgress: ratio(1),
      bug: null,
      reviewedByPlayer: false,
      createdAtSec: seconds(0),
      riskTag: "logic",
    };

    // Completes a 14-line hunk in at most 3 taps at stepSize=1!
    let cursor = 0;
    let taps = 0;
    while (cursor < hunk.lines.length && taps < 10) {
      const next = advanceCollapsedReviewCursor(hunk, cursor, 1);
      cursor = next.nextLines;
      taps += 1;
      if (next.isComplete) break;
    }
    expect(taps).toBeLessThanOrEqual(3);
    expect(cursor).toBe(hunk.lines.length);
  });
});
