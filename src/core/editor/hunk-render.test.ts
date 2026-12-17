import { describe, expect, it } from "vitest";
import type { HunkTemplateDef } from "../content/schemas";
import { ACT1_TICKETS } from "../content/tickets";
import { createInitialState } from "../state";
import { seconds } from "../units";
import { interpolateSlots, renderEditorHunk } from "./hunk-render";

const TEST_TEMPLATES: readonly HunkTemplateDef[] = [
  {
    id: "ht-ui-1",
    filePathTemplate: "src/ui/{{component}}.tsx",
    act: 1,
    tags: ["ui"],
    cleanLines: [
      { kind: "context", text: "export function {{component}}() {" },
      { kind: "add", text: "  const label = '{{field}}';" },
      { kind: "add", text: "  const route = '{{route}}';" },
      { kind: "add", text: "  return <button data-r={route}>{label}</button>;" },
      { kind: "context", text: "}" },
    ],
    bugVariants: [
      {
        bugType: "agent_wandered",
        lineIndex: 3,
        buggyText: "  return null;",
        buggyKind: "remove",
        tell: "Unrelated file modified",
        filePathOverride: "src/auth/{{entity}}-session.ts",
        diffStatOverride: { added: 412, removed: 388 },
      },
      {
        bugType: "stub",
        lineIndex: 1,
        buggyText: "  throw new Error('not implemented');",
        tell: "Stub left behind",
      },
    ],
  },
  {
    id: "ht-ui-2",
    filePathTemplate: "src/ui/{{component}}-view.tsx",
    act: 1,
    tags: ["ui"],
    cleanLines: [
      { kind: "context", text: "export const route = '{{route}}';" },
      { kind: "add", text: "export const name = '{{fnName}}';" },
      { kind: "add", text: "export const entity = '{{entity}}';" },
      { kind: "context", text: "export const ok = true;" },
    ],
    bugVariants: [
      { bugType: "null_check", lineIndex: 1, buggyText: "export const name = null;", tell: "Null" },
    ],
  },
];

const LONG_TEMPLATE: HunkTemplateDef = {
  id: "ht-ui-long",
  filePathTemplate: "src/ui/{{component}}-panel.tsx",
  act: 1,
  tags: ["ui"],
  cleanLines: [
    { kind: "context", text: "export function {{component}}Panel() {" },
    { kind: "add", text: "  const a = '{{entity}}';" },
    { kind: "add", text: "  const b = '{{field}}';" },
    { kind: "add", text: "  const c = '{{route}}';" },
    { kind: "add", text: "  const d = '{{fnName}}';" },
    { kind: "add", text: "  const e = a.trim();" },
    { kind: "add", text: "  const f = b.trim();" },
    { kind: "add", text: "  const g = c.trim();" },
    { kind: "add", text: "  return <section>{d}{e}{f}{g}</section>;" },
    { kind: "context", text: "}" },
  ],
  bugVariants: [
    {
      bugType: "stub",
      lineIndex: 5,
      buggyText: "  throw new Error('todo');",
      tell: "Unfinished stub",
    },
  ],
};

describe("hunk rendering, slot interpolation, and uniform window slicing", () => {
  it("interpolates all 7 ticket domain slots cleanly", () => {
    const slots = ACT1_TICKETS[0].domainSlots;
    const rendered = interpolateSlots(
      "{{entity}}:{{entityType}}:{{entityPlural}}:{{field}}:{{route}}:{{component}}:{{fnName}}",
      slots,
    );
    expect(rendered).toContain(slots.entity);
    expect(rendered).toContain(slots.fnName);
    expect(rendered).not.toContain("{{");
  });

  it("always renders Act 1 second-0 hunks with >= 4 readable lines and valid bug.lineIndex bounds", () => {
    let sawBug = false;
    for (let seed = 1; seed <= 60; seed += 1) {
      const rendered = renderEditorHunk(createInitialState(seed), ACT1_TICKETS[0], 0);
      expect(rendered.hunk.lines.length).toBeGreaterThanOrEqual(4);
      expect(rendered.hunk.lines.length).toBeLessThanOrEqual(8);
      if (rendered.hunk.bug !== null) {
        sawBug = true;
        expect(rendered.hunk.bug.lineIndex).toBeGreaterThanOrEqual(0);
        expect(rendered.hunk.bug.lineIndex).toBeLessThan(rendered.hunk.lines.length);
      }
    }
    expect(sawBug).toBe(true);
  });

  it("produces varying start lineNumbers for clean sliced hunks over 8 lines (no line-1 tell)", () => {
    const cleanStarts = new Set<number>();
    const activeGpBase = {
      ...createInitialState(1),
      events: {
        ...createInitialState(1).events,
        activeEvent: {
          kind: "golden_prompt" as const,
          id: "gp-1",
          phase: "active" as const,
          remainingSec: seconds(10),
          durationSec: seconds(10),
          speedMultiplier: 5,
        },
      },
    };
    for (let seed = 1; seed <= 30; seed += 1) {
      const s = { ...activeGpBase, rng: createInitialState(seed).rng };
      const rendered = renderEditorHunk(s, ACT1_TICKETS[0], 0, [LONG_TEMPLATE]);
      expect(rendered.hunk.bug).toBeNull();
      expect(rendered.hunk.lines).toHaveLength(8);
      cleanStarts.add(rendered.hunk.lines[0]?.lineNumber ?? -1);
    }
    expect(cleanStarts.size).toBeGreaterThan(1);
  });

  it("applies multi-variant overrides and slices buggy >8-line windows cleanly", () => {
    const withQuill = {
      ...createInitialState(44),
      model: { ...createInitialState(44).model, activeModelId: "quill-chat" },
    };
    let sawOverride = false;
    let sawFullSlice = false;
    for (let seed = 1; seed <= 40; seed += 1) {
      const s = { ...withQuill, rng: createInitialState(seed).rng };
      const rendered = renderEditorHunk(s, ACT1_TICKETS[0], 0, TEST_TEMPLATES);
      if (rendered.hunk.lines.length >= 4) sawFullSlice = true;
      if (rendered.hunk.diffStatOverride !== undefined) {
        sawOverride = true;
        expect(rendered.hunk.filePath).not.toContain("{{");
      }
    }
    expect(sawFullSlice).toBe(true);
    expect(sawOverride).toBe(true);

    const boostedState = {
      ...createInitialState(99),
      model: { ...createInitialState(99).model, activeModelId: "quill-chat" },
      upgrades: { ...createInitialState(99).upgrades, tools: { context_boost: 1 } },
    };
    let sawBugSliced = false;
    for (let seed = 1; seed <= 40; seed += 1) {
      const r = renderEditorHunk(
        { ...boostedState, rng: createInitialState(seed).rng },
        ACT1_TICKETS[0],
        0,
        [LONG_TEMPLATE],
      );
      if (r.hunk.bug !== null) {
        expect(r.hunk.lines).toHaveLength(8);
        expect(r.hunk.bug.lineIndex).toBeGreaterThanOrEqual(0);
        expect(r.hunk.bug.lineIndex).toBeLessThan(r.hunk.lines.length);
        sawBugSliced = true;
        break;
      }
    }
    expect(sawBugSliced).toBe(true);
  });
});
