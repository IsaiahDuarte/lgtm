import { describe, expect, it } from "vitest";
import type { BugType } from "../../domain-types";
import { BUG_TYPE_LIST } from "../bugs";
import { ACT1_HUNK_TEMPLATES } from "../hunks";
import type { HunkTag, HunkTemplateDef, TicketDef, TicketDomainSlots } from "../schemas";
import { ACT1_TICKETS } from "../tickets";
import { ACT2_HUNK_TEMPLATES } from "./hunks-act2";
import { ACT3_HUNK_TEMPLATES } from "./hunks-act3";
import { ACT2_TICKETS } from "./tickets-act2";
import { ACT3_TICKETS } from "./tickets-act3";

interface ActContent {
  readonly act: 2 | 3;
  readonly tickets: readonly TicketDef[];
  readonly templates: readonly HunkTemplateDef[];
  readonly storyNumbers: readonly [first: number, last: number];
  readonly fillerNumbers: readonly number[];
  readonly bugNumbers: readonly number[];
  readonly bossBeats: Readonly<Record<string, readonly [min: number, max: number]>>;
}

const ACTS: readonly ActContent[] = [
  {
    act: 2,
    tickets: ACT2_TICKETS,
    templates: ACT2_HUNK_TEMPLATES,
    storyNumbers: [21, 40],
    fillerNumbers: [911, 912],
    bugNumbers: [961, 962],
    bossBeats: { act2_boss_audit: [29, 31], act2_boss_sev1: [39, 40] },
  },
  {
    act: 3,
    tickets: ACT3_TICKETS,
    templates: ACT3_HUNK_TEMPLATES,
    storyNumbers: [41, 60],
    fillerNumbers: [
      921, 922, 923, 924, 925, 926, 927, 928, 929, 930, 931, 932, 933, 934, 935, 936, 937, 938,
    ],
    bugNumbers: [971, 972],
    bossBeats: { act3_boss_launch_day: [50, 54], act3_finale_the_pr: [60, 60] },
  },
];

const ALL_TICKETS: readonly TicketDef[] = [...ACT1_TICKETS, ...ACT2_TICKETS, ...ACT3_TICKETS];
const ALL_TEMPLATES: readonly HunkTemplateDef[] = [
  ...ACT1_HUNK_TEMPLATES,
  ...ACT2_HUNK_TEMPLATES,
  ...ACT3_HUNK_TEMPLATES,
];

const VALID_SLOT_KEYS = {
  entity: true,
  entityType: true,
  entityPlural: true,
  field: true,
  route: true,
  component: true,
  fnName: true,
} as const satisfies Readonly<Record<keyof TicketDomainSlots, true>>;

const VALID_TAGS = {
  ui: true,
  api: true,
  test: true,
  schema: true,
  config: true,
} as const satisfies Readonly<Record<HunkTag, true>>;

/** Mirrors tools/check-secrets.ts so a fake secret can never trip the real scanner. */
const SECRET_SCANNER_PATTERNS: readonly RegExp[] = [
  /\bAKIA[0-9A-Z]{16}\b/,
  /\b(ghp_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9_]{20,})\b/,
  /\bxox[baprs]-[0-9A-Za-z-]{10,}\b/,
  /\bsk-[A-Za-z0-9]{24,}\b/,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
];

const PLACEHOLDER_REGEX = /\{\{([a-zA-Z0-9_]+)\}\}/g;
const STORY_ID_REGEX = /^t[23]-\d{2}-[a-z0-9-]+$/;

function isSlotKey(key: string): key is keyof TicketDomainSlots {
  return Object.hasOwn(VALID_SLOT_KEYS, key);
}

const SLOT_KEYS: readonly (keyof TicketDomainSlots)[] =
  Object.keys(VALID_SLOT_KEYS).filter(isSlotKey);

function extractPlaceholders(text: string): readonly string[] {
  return Array.from(text.matchAll(PLACEHOLDER_REGEX), (match) => match[1] ?? "");
}

function fillSlots(text: string, slots: TicketDomainSlots): string {
  return text.replace(PLACEHOLDER_REGEX, (raw, key: string) => (isSlotKey(key) ? slots[key] : raw));
}

function templateTexts(template: HunkTemplateDef): readonly string[] {
  return [
    template.filePathTemplate,
    ...template.cleanLines.map((line) => line.text),
    ...template.bugVariants.flatMap((variant) => [
      variant.buggyText,
      variant.filePathOverride ?? "",
    ]),
  ];
}

function expectUnique(values: readonly (string | number)[]): void {
  const seen = new Set<string | number>();
  const duplicates: (string | number)[] = [];
  for (const value of values) {
    if (seen.has(value)) duplicates.push(value);
    seen.add(value);
  }
  expect(duplicates).toEqual([]);
}

describe("Acts 1-3 global uniqueness", () => {
  it("keeps ticket ids, numbers, and preview feature keys unique across all three acts", () => {
    expectUnique(ALL_TICKETS.map((ticket) => ticket.id));
    expectUnique(ALL_TICKETS.map((ticket) => ticket.number));
    expectUnique(ALL_TICKETS.map((ticket) => ticket.previewFeatureKey));
  });

  it("keeps hunk template ids and story beat ids unique across all three acts", () => {
    expectUnique(ALL_TEMPLATES.map((template) => template.id));
    expectUnique(ALL_TICKETS.flatMap((ticket) => ticket.storyBeatId ?? []));
  });

  it("brings V1 to the spec §11 target of ~60 story tickets and ~150 hunk templates", () => {
    expect(ALL_TICKETS.filter((ticket) => !ticket.isFiller)).toHaveLength(60);
    expect(ALL_TEMPLATES.length).toBeGreaterThanOrEqual(150);
  });
});

describe.each(ACTS)("Act $act tickets", ({ act, tickets, templates, ...expected }) => {
  const story = tickets.filter((ticket) => !ticket.isFiller);
  const filler = tickets.filter((ticket) => ticket.isFiller);

  it("numbers 20 contiguous story tickets with well-formed ids, then fillers and bug tickets", () => {
    const [first, last] = expected.storyNumbers;
    expect(story.map((ticket) => ticket.number)).toEqual(
      Array.from({ length: last - first + 1 }, (_, i) => first + i),
    );
    for (const [index, ticket] of story.entries()) {
      expect(ticket.id).toMatch(STORY_ID_REGEX);
      expect(ticket.id.startsWith(`t${String(act)}-${String(index + 1).padStart(2, "0")}-`)).toBe(
        true,
      );
    }

    const fillers = filler.filter((ticket) => ticket.isBugTicket !== true);
    const bugs = filler.filter((ticket) => ticket.isBugTicket === true);
    expect(fillers.map((ticket) => ticket.number)).toEqual(expected.fillerNumbers);
    expect(bugs.map((ticket) => ticket.number)).toEqual(expected.bugNumbers);
    for (const ticket of fillers)
      expect(ticket.id.startsWith(`t${String(act)}-filler-`)).toBe(true);
    for (const ticket of bugs) expect(ticket.id.startsWith(`t${String(act)}-bug-`)).toBe(true);
    for (const ticket of story) expect(ticket.isBugTicket).toBeUndefined();
  });

  it("gives every ticket its act, copy, valid unique tags, positive rewards, and full domain slots", () => {
    for (const ticket of tickets) {
      expect(ticket.act).toBe(act);
      expect(ticket.title.length).toBeGreaterThan(0);
      expect(ticket.commitSubject.length).toBeGreaterThan(0);
      expect(ticket.previewFeatureKey).toMatch(/^[a-z0-9_]+$/);
      expect(ticket.tags.length).toBeGreaterThan(0);
      expect(new Set(ticket.tags).size).toBe(ticket.tags.length);
      for (const tag of ticket.tags) expect(Object.hasOwn(VALID_TAGS, tag)).toBe(true);
      expect(ticket.hunksRequired).toBeGreaterThan(0);
      expect(ticket.baseUsersReward).toBeGreaterThan(0);
      expect(ticket.baseArrReward).toBeGreaterThan(0);
      for (const key of SLOT_KEYS) expect(ticket.domainSlots[key].length).toBeGreaterThan(0);
    }
  });

  it("escalates story ticket size and rewards monotonically through the act", () => {
    for (const [index, ticket] of story.slice(1).entries()) {
      const previous = story[index];
      expect(ticket.hunksRequired).toBeGreaterThan(previous?.hunksRequired ?? 0);
      expect(ticket.baseUsersReward).toBeGreaterThan(previous?.baseUsersReward ?? 0);
      expect(ticket.baseArrReward).toBeGreaterThan(previous?.baseArrReward ?? 0);
    }
  });

  it("tags each boss climax on exactly one story ticket at the spec §5 position", () => {
    for (const [beatId, [min, max]] of Object.entries(expected.bossBeats)) {
      const tagged = tickets.filter((ticket) => ticket.storyBeatId === beatId);
      expect(tagged).toHaveLength(1);
      expect(tagged[0]?.isFiller).toBe(false);
      expect(tagged[0]?.number).toBeGreaterThanOrEqual(min);
      expect(tagged[0]?.number).toBeLessThanOrEqual(max);
    }
  });

  it("covers every ticket tag with at least one hunk template from the same act", () => {
    const templateTags = new Set(templates.flatMap((template) => template.tags));
    for (const ticket of tickets) {
      for (const tag of ticket.tags) expect(templateTags.has(tag)).toBe(true);
    }
  });

  it("renders every matching template for every ticket with no leftover placeholders", () => {
    for (const ticket of tickets) {
      const matching = templates.filter((template) =>
        template.tags.some((tag) => ticket.tags.includes(tag)),
      );
      expect(matching.length).toBeGreaterThan(0);
      for (const text of matching.flatMap(templateTexts)) {
        expect(fillSlots(text, ticket.domainSlots)).not.toContain("{{");
      }
    }
  });
});

describe.each(ACTS)("Act $act hunk templates (§5 validation)", ({ act, templates }) => {
  const variants = templates.flatMap((template) => template.bugVariants);

  it("ships ~55 templates and covers all 10 bug types", () => {
    expect(templates.length).toBeGreaterThanOrEqual(50);
    const covered = new Set<BugType>(variants.map((variant) => variant.bugType));
    expect([...covered].sort()).toEqual(BUG_TYPE_LIST.map((def) => def.bugType).sort());
  });

  it("keeps 4-10 clean lines, valid tags, the right act, and at least one bug variant", () => {
    for (const template of templates) {
      expect(template.act).toBe(act);
      expect(template.id.startsWith(`ht-act${String(act)}-`)).toBe(true);
      expect(template.cleanLines.length).toBeGreaterThanOrEqual(4);
      expect(template.cleanLines.length).toBeLessThanOrEqual(10);
      expect(template.tags.length).toBeGreaterThan(0);
      for (const tag of template.tags) expect(Object.hasOwn(VALID_TAGS, tag)).toBe(true);
      expect(template.bugVariants.length).toBeGreaterThanOrEqual(1);
    }
  });

  it("makes every variant a genuine in-range one-line swap with a tell", () => {
    for (const template of templates) {
      for (const variant of template.bugVariants) {
        expect(Number.isInteger(variant.lineIndex)).toBe(true);
        const clean = template.cleanLines[variant.lineIndex];
        expect(clean).toBeDefined();
        const isNoOp =
          variant.buggyText === clean?.text && (variant.buggyKind ?? clean.kind) === clean.kind;
        expect(isNoOp).toBe(false);
        expect(variant.tell.length).toBeGreaterThan(0);
      }
    }
  });

  it("uses only the 7 valid {{slot}} placeholders in paths, lines, and variants", () => {
    for (const text of templates.flatMap(templateTexts)) {
      for (const slot of extractPlaceholders(text)) expect(isSlotKey(slot)).toBe(true);
    }
  });

  it("gives agent_wandered (and only agent_wandered) a file path and diff stat override", () => {
    for (const variant of variants) {
      const hasOverrides =
        variant.filePathOverride !== undefined && variant.diffStatOverride !== undefined;
      const hasAnyOverride =
        variant.filePathOverride !== undefined || variant.diffStatOverride !== undefined;
      expect(variant.bugType === "agent_wandered" ? hasOverrides : !hasAnyOverride).toBe(true);
      if (variant.diffStatOverride === undefined) continue;
      expect(variant.diffStatOverride.added + variant.diffStatOverride.removed).toBeGreaterThan(0);
    }
  });

  it("deletes tests only by removing a line or skipping the test", () => {
    for (const variant of variants.filter((v) => v.bugType === "deleted_tests")) {
      expect(variant.buggyKind === "remove" || /\b(it|test)\.skip\(/.test(variant.buggyText)).toBe(
        true,
      );
    }
  });

  it("keeps hardcoded secrets clearly fake and invisible to the repo secret scanner", () => {
    for (const variant of variants.filter((v) => v.bugType === "hardcoded_secret")) {
      expect(variant.buggyText).toMatch(/demo|dev_key|hunter2/);
    }
    for (const text of templates.flatMap(templateTexts)) {
      for (const pattern of SECRET_SCANNER_PATTERNS) expect(pattern.test(text)).toBe(false);
    }
  });
});
