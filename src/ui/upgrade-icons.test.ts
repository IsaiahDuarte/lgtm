import { describe, expect, it } from "vitest";
import { ALL_UPGRADES } from "../core/content/catalog";
import { ACHIEVEMENT_ICON_IDS, isSpriteIconId } from "./icon-ids";
import {
  AUTO_SCAN_ICON,
  UPGRADE_CATEGORY_ICONS,
  UPGRADE_EFFECT_ICONS,
  upgradeIconId,
} from "./upgrade-icons";

/** Effect kinds that intentionally share a glyph because they mean the same thing to the player. */
const SHARED_MEANINGS: ReadonlySet<string> = new Set([
  "upg-context",
  "upg-dnd",
  "upg-yolo",
  "upg-scan",
  "upg-team",
]);

/** V9 upgrades whose spec-assigned glyphs live in core sprite icons rather than `upg-*`. */
const V9_CORE_GLYPHS: ReadonlySet<string> = new Set(["lock", "eye", "users"]);

describe("upgradeIconId", () => {
  it("maps every V1 upgrade to an existing upg-* or V9 spec sprite glyph", () => {
    for (const upgrade of ALL_UPGRADES) {
      const iconId = upgradeIconId(upgrade);
      expect(isSpriteIconId(iconId), upgrade.id).toBe(true);
      expect(iconId.startsWith("upg-") || V9_CORE_GLYPHS.has(iconId), upgrade.id).toBe(true);
    }
  });

  it("never reuses an achievement glyph", () => {
    const reserved: ReadonlySet<string> = new Set(ACHIEVEMENT_ICON_IDS);
    for (const upgrade of ALL_UPGRADES) expect(reserved.has(upgradeIconId(upgrade))).toBe(false);
  });

  it("tells the two toggle unlocks and Focus Filter apart from their shared effect kinds", () => {
    const byId = new Map(ALL_UPGRADES.map((upgrade) => [upgrade.id, upgradeIconId(upgrade)]));
    expect(byId.get("yolo_mode_unlock")).toBe("upg-yolo");
    expect(byId.get("friday_deploys_unlock")).toBe("upg-friday");
    expect(byId.get("dnd_mode")).toBe("upg-dnd");
    expect(byId.get("coffee_pot")).toBe("upg-flow");
  });

  it("gives distinct effects distinct glyphs (except declared shared meanings)", () => {
    const seen = new Map<string, string>();
    for (const [kind, iconId] of Object.entries(UPGRADE_EFFECT_ICONS)) {
      const previous = seen.get(iconId);
      if (previous !== undefined && !SHARED_MEANINGS.has(iconId)) {
        expect.fail(`${kind} and ${previous} both use ${iconId}`);
      }
      seen.set(iconId, kind);
    }
  });

  it("only repeats a glyph inside one tab when the upgrades share an effect kind", () => {
    const tabs = new Map<string, Map<string, string>>();
    for (const upgrade of ALL_UPGRADES) {
      const tab = tabs.get(upgrade.category) ?? new Map<string, string>();
      tabs.set(upgrade.category, tab);
      const iconId = upgradeIconId(upgrade);
      const kind = tab.get(iconId);
      if (kind !== undefined)
        expect(kind, `${upgrade.id} in ${upgrade.category}`).toBe(upgrade.effectKind);
      tab.set(iconId, upgrade.effectKind);
    }
  });

  it("has category and Auto-scan glyphs in the sprite", () => {
    for (const iconId of Object.values(UPGRADE_CATEGORY_ICONS))
      expect(isSpriteIconId(iconId)).toBe(true);
    expect(isSpriteIconId(AUTO_SCAN_ICON)).toBe(true);
  });
});
