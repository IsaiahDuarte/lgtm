import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { TIER_ORDER } from "../core/content/model-tiers";
import { BADGE_META, BADGE_SHELVES } from "./badge-icons";
import {
  ACHIEVEMENT_ICON_IDS,
  isSpriteIconId,
  SPRITE_ICON_IDS,
  STICKER_ICON_IDS,
  TAKEOVER_VISUALS,
  TIER_ICON,
  TIER_ICON_IDS,
  V6_ICON_IDS,
} from "./icon-ids";
import { UPGRADE_CATEGORY_ICONS, UPGRADE_EFFECT_ICONS, TOGGLE_UNLOCK_ICONS } from "./upgrade-icons";

const UI_DIR = import.meta.dirname;
const SRC_DIR = resolve(UI_DIR, "..");
const SPRITE = readFileSync(resolve(UI_DIR, "icons.svg"), "utf8");

function spriteSymbolIds(): readonly string[] {
  return [...SPRITE.matchAll(/<symbol id="i-([a-z0-9-]+)"/g)].map((match) => match[1] ?? "");
}

/** Minimal well-formedness check (no DOMParser in the node test env): balanced, properly nested tags. */
function xmlNestingErrors(xml: string): readonly string[] {
  const errors: string[] = [];
  const stack: string[] = [];
  const body = xml.replace(/<!--[\s\S]*?-->/g, "");
  for (const match of body.matchAll(/<(\/?)([a-zA-Z][\w:-]*)\b[^>]*?(\/?)>/g)) {
    const [, closing, name = "", selfClosing] = match;
    if (selfClosing) continue;
    if (!closing) stack.push(name);
    else if (stack.pop() !== name) errors.push(`unexpected </${name}> at ${String(match.index)}`);
  }
  if (stack.length > 0) errors.push(`unclosed: ${stack.join(", ")}`);
  if (body.replace(/<[^>]*>/g, "").trim() !== "") errors.push("stray text outside tags");
  return errors;
}

function symbolBody(id: string): string {
  const match = new RegExp(`<symbol id="i-${id}" viewBox="0 0 24 24">([\\s\\S]*?)</symbol>`).exec(
    SPRITE,
  );
  return match?.[1] ?? "";
}

function sourceFiles(dir: string): readonly string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return entry.name.endsWith(".ts") && !entry.name.endsWith(".test.ts") ? [path] : [];
  });
}

describe("icon sprite", () => {
  it("declares every symbol exactly once", () => {
    const ids = spriteSymbolIds();
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("keeps SPRITE_ICON_IDS and icons.svg in lockstep (same ids, same order)", () => {
    expect([...SPRITE_ICON_IDS]).toEqual(spriteSymbolIds());
  });

  it("draws every symbol on the shared 24px grid", () => {
    const symbols = [...SPRITE.matchAll(/<symbol [^>]*>/g)].map((match) => match[0]);
    expect(symbols.length).toBe(SPRITE_ICON_IDS.length);
    for (const tag of symbols) expect(tag).toContain('viewBox="0 0 24 24"');
  });

  it('resolves every literal icon("…") id used in src/', () => {
    const missing: string[] = [];
    for (const file of sourceFiles(SRC_DIR)) {
      const text = readFileSync(file, "utf8");
      for (const match of text.matchAll(/\bicon\("([a-z0-9-]+)"/g)) {
        const id = match[1] ?? "";
        if (!isSpriteIconId(id)) missing.push(`${file}: ${id}`);
      }
    }
    expect(missing).toEqual([]);
  });

  it("resolves every badge and shelf glyph", () => {
    for (const meta of Object.values(BADGE_META)) expect(isSpriteIconId(meta.iconId)).toBe(true);
    for (const shelf of BADGE_SHELVES) expect(isSpriteIconId(shelf.iconId)).toBe(true);
  });

  it("is well-formed XML (balanced, nested tags; quoted attributes)", () => {
    expect(xmlNestingErrors(SPRITE)).toEqual([]);
    for (const tag of SPRITE.match(/<[a-z][^>]*>/g) ?? []) {
      expect(tag.replace(/\s[\w:-]+="[^"]*"/g, "")).toMatch(/^<[a-z][\w:-]*\s*\/?>$/);
    }
  });

  it("narrows only real sprite ids", () => {
    expect(isSpriteIconId("incident-siren")).toBe(true);
    expect(isSpriteIconId("i-incident-siren")).toBe(false);
    expect(isSpriteIconId("")).toBe(false);
  });
});

describe("v6 sprite glyphs (spec §5.5)", () => {
  const v6Juice = [
    "combo",
    "crit",
    "one-shot",
    "jackpot",
    "dice",
    "debt",
    "rewrite",
    "surge",
    "stance-careful",
    "stance-ultra",
    "stance-yolo",
    "autopilot",
    "org-map",
    "sparkline",
    "benchmark",
    "necromancer",
    "wander",
    "merge-lord",
  ];
  const stickers = [
    "friday",
    "10k-pr",
    "rm-rf",
    "wfm",
    "10x",
    "necro",
    "oneshot",
    "merge-lord",
    "rust",
    "front-page",
    "combo",
    "jackpot",
    "thinking",
    "blind",
    "autopilot",
    "apology",
  ].map((slug) => `stk-${slug}`);

  it("adds exactly the 18 juice glyphs and 16 sticker glyphs (+34 symbols)", () => {
    expect([...V6_ICON_IDS]).toEqual(v6Juice);
    expect([...STICKER_ICON_IDS]).toEqual(stickers);
    for (const id of [...v6Juice, ...stickers]) expect(isSpriteIconId(id)).toBe(true);
    expect(new Set([...V6_ICON_IDS, ...STICKER_ICON_IDS]).size).toBe(34);
  });

  it("draws them as monochrome currentColor strokes on the 24px grid (no transforms, no literals)", () => {
    for (const id of [...V6_ICON_IDS, ...STICKER_ICON_IDS]) {
      const body = symbolBody(id);
      expect(body, id).not.toBe("");
      expect(body, id).not.toMatch(/transform=|stroke=|style=|#[0-9a-f]{3,8}\b/i);
      for (const fill of body.matchAll(/fill="([^"]*)"/g)) expect(fill[1], id).toBe("currentColor");
    }
  });

  it("never reuses an achievement glyph or the leaderboard crown", () => {
    const reserved = new Set<string>([...ACHIEVEMENT_ICON_IDS, "crown"]);
    const added: readonly string[] = [...V6_ICON_IDS, ...STICKER_ICON_IDS];
    expect(added.filter((id) => reserved.has(id))).toEqual([]);
  });
});

describe("one icon = one meaning", () => {
  const reserved: ReadonlySet<string> = new Set(ACHIEVEMENT_ICON_IDS);

  it("never uses achievement glyphs for takeovers or upgrades", () => {
    const nonAchievement = [
      ...Object.values(TAKEOVER_VISUALS).map((visual) => visual.iconId),
      ...Object.values(UPGRADE_EFFECT_ICONS),
      ...Object.values(UPGRADE_CATEGORY_ICONS),
      ...Object.values(TOGGLE_UNLOCK_ICONS),
    ];
    expect(nonAchievement.filter((id) => reserved.has(id))).toEqual([]);
  });

  it("gives every takeover its own glyph and band", () => {
    const visuals = Object.values(TAKEOVER_VISUALS);
    expect(new Set(visuals.map((visual) => visual.iconId)).size).toBe(visuals.length);
    expect(new Set(visuals.map((visual) => visual.bandClass)).size).toBe(visuals.length);
  });
});

describe("v7 tier role emblems (spec §3)", () => {
  const expectedTierIds = [
    "tier-starter",
    "tier-fast",
    "tier-workhorse",
    "tier-heavy",
    "tier-flagship",
  ];
  const ALLOWED_TIER_GLYPH_FILES = new Set([
    "src/ui/icon-ids.ts",
    "src/ui/upgrades-row.ts",
    "src/ui/benchmark-modal.ts",
    "src/ui/benchmark-modal-view.ts",
    "src/ui/v9-seats-row.ts",
    "src/ui/v9-seats-sheet.ts",
    "src/render/tier-pill-model.ts",
    "src/render/tier-pill.ts",
    "src/render/org-map.ts",
    "src/render/org-lane-model.ts",
  ]);

  it("declares all 5 role emblems in icons.svg and maps every ModelTierRole", () => {
    expect([...TIER_ICON_IDS]).toEqual(expectedTierIds);
    expect(TIER_ORDER.map((role) => TIER_ICON[role])).toEqual(expectedTierIds);
    for (const id of expectedTierIds) expect(isSpriteIconId(id)).toBe(true);
  });

  it("draws all 5 tier emblems as monochrome currentColor strokes on the 24px grid", () => {
    for (const id of TIER_ICON_IDS) {
      const body = symbolBody(id);
      expect(body, id).not.toBe("");
      expect(body, id).not.toMatch(/transform=|stroke=|style=|#[0-9a-f]{3,8}\b/i);
      for (const fill of body.matchAll(/fill="([^"]*)"/g)) expect(fill[1], id).toBe("currentColor");
    }
  });

  it("keeps tier glyphs confined to the pill, strip, shop model rows, and Benchmark card", () => {
    const pattern = /\b(?:TIER_ICON\b|tier-(?:starter|fast|workhorse|heavy|flagship))\b/;
    const violations: string[] = [];
    for (const file of sourceFiles(SRC_DIR)) {
      const rel = `src/${file.slice(SRC_DIR.length + 1).replaceAll("\\", "/")}`;
      if (ALLOWED_TIER_GLYPH_FILES.has(rel)) continue;
      const text = readFileSync(file, "utf8");
      if (pattern.test(text)) violations.push(rel);
    }
    expect(violations).toEqual([]);
  });
});
