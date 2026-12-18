import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { BADGE_META, BADGE_SHELVES } from "./badge-icons";
import {
  ACHIEVEMENT_ICON_IDS,
  isSpriteIconId,
  SPRITE_ICON_IDS,
  TAKEOVER_VISUALS,
} from "./icon-ids";
import { UPGRADE_CATEGORY_ICONS, UPGRADE_EFFECT_ICONS, TOGGLE_UNLOCK_ICONS } from "./upgrade-icons";

const UI_DIR = import.meta.dirname;
const SRC_DIR = resolve(UI_DIR, "..");
const SPRITE = readFileSync(resolve(UI_DIR, "icons.svg"), "utf8");

function spriteSymbolIds(): readonly string[] {
  return [...SPRITE.matchAll(/<symbol id="i-([a-z0-9-]+)"/g)].map((match) => match[1] ?? "");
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

  it("narrows only real sprite ids", () => {
    expect(isSpriteIconId("incident-siren")).toBe(true);
    expect(isSpriteIconId("i-incident-siren")).toBe(false);
    expect(isSpriteIconId("")).toBe(false);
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
