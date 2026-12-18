import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { ALL_SQUAWK_LINES } from "../core/content/catalog";
import { isSpriteIconId } from "./icon-ids";
import {
  FALLBACK_REACTION_GLYPH,
  normalizeEmoji,
  reactionAriaLabel,
  reactionGlyph,
  splitEmojiText,
} from "./reaction-icons";

const CONTENT_DIR = resolve(import.meta.dirname, "../core/content");

function contentFiles(dir: string): readonly string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return contentFiles(path);
    return entry.name.endsWith(".ts") && !entry.name.endsWith(".test.ts") ? [path] : [];
  });
}

function glyphRaws(text: string): readonly string[] {
  return splitEmojiText(text).flatMap((segment) => (segment.kind === "glyph" ? [segment.raw] : []));
}

describe("reactionGlyph", () => {
  it("maps every Squawk reaction key in content to a known sprite glyph", () => {
    const unknown: string[] = [];
    for (const line of ALL_SQUAWK_LINES) {
      for (const key of Object.keys(line.reactions ?? {})) {
        const glyph = reactionGlyph(key);
        if (!glyph.known || !isSpriteIconId(glyph.iconId)) unknown.push(`${line.id}: ${key}`);
      }
    }
    expect(unknown).toEqual([]);
  });

  it("maps every emoji anywhere in src/core/content (messages, copy, statuses)", () => {
    const unknown = new Set<string>();
    for (const file of contentFiles(CONTENT_DIR)) {
      for (const raw of glyphRaws(readFileSync(file, "utf8"))) {
        if (!reactionGlyph(raw).known) unknown.add(raw);
      }
    }
    expect([...unknown]).toEqual([]);
  });

  it("covers the core reaction set from the audit", () => {
    for (const raw of [
      "🔥",
      "💀",
      "👀",
      "🚀",
      "🙏",
      "😂",
      "🎉",
      "❤️",
      "👍",
      "😱",
      "😭",
      "🤖",
      "☕",
      "💯",
      "⚡",
      "🐛",
    ]) {
      expect(reactionGlyph(raw).known, raw).toBe(true);
    }
  });

  it("ignores presentation selectors and skin tones", () => {
    expect(normalizeEmoji("❤️")).toBe("❤");
    expect(reactionGlyph("👍🏽")).toEqual(reactionGlyph("👍"));
    expect(reactionGlyph("⚔️").iconId).toBe("r-swords");
  });

  it("renders every mapped emoji with a full-colour r-* glyph, never a monochrome UI icon", () => {
    const sprite = readFileSync(resolve(import.meta.dirname, "icons.svg"), "utf8");
    for (const raw of [
      "🚀",
      "☕",
      "⚡",
      "🐛",
      "⚠️",
      "🔴",
      "🚨",
      "🔑",
      "🌙",
      "🔔",
      "⏳",
      "🟡",
      "💻",
      "🐈",
    ]) {
      const { iconId } = reactionGlyph(raw);
      expect(iconId, raw).toMatch(/^r-/);
      const symbol =
        new RegExp(`<symbol id="i-${iconId}"[^>]*>(.*?)</symbol>`).exec(sprite)?.[1] ?? "";
      expect(symbol, iconId).toMatch(/fill="#[0-9a-f]{6}"/);
      expect(symbol, iconId).not.toContain("currentColor");
    }
  });

  it("falls back to the neutral glyph instead of tofu", () => {
    expect(reactionGlyph("🦑")).toBe(FALLBACK_REACTION_GLYPH);
    expect(reactionGlyph("")).toBe(FALLBACK_REACTION_GLYPH);
    expect(isSpriteIconId(FALLBACK_REACTION_GLYPH.iconId)).toBe(true);
  });

  it("builds a spoken label with the count", () => {
    expect(reactionAriaLabel("🔥", 1)).toBe("fire, 1 reaction");
    expect(reactionAriaLabel("💀", 3)).toBe("skull, 3 reactions");
  });
});

describe("splitEmojiText", () => {
  it("returns plain text untouched", () => {
    expect(splitEmojiText("ship it → prod · ◆ 2 ™")).toEqual([
      { kind: "text", text: "ship it → prod · ◆ 2 ™" },
    ]);
    expect(splitEmojiText("")).toEqual([]);
  });

  it("splits emoji (with VS16, skin tones and ZWJ joins) into glyph segments", () => {
    const segments = splitEmojiText("🚀 shipped ⚠️ careful 👍🏽!👩‍💻");
    expect(segments.map((segment) => segment.kind)).toEqual([
      "glyph",
      "text",
      "glyph",
      "text",
      "glyph",
      "text",
      "glyph",
    ]);
    expect(glyphRaws("🚀 shipped ⚠️ careful 👍🏽!👩‍💻")).toEqual(["🚀", "⚠️", "👍🏽", "👩‍💻"]);
    const first = segments[0];
    expect(first?.kind === "glyph" ? first.glyph.iconId : null).toBe("r-rocket");
  });

  it("keeps skin-toned non-Emoji_Presentation graphemes and tag flags intact", () => {
    const segments = splitEmojiText("peace ✌🏽 scotland 🏴󠁧󠁢󠁳󠁣󠁴󠁿 done");
    expect(segments.map((segment) => segment.kind)).toEqual([
      "text",
      "glyph",
      "text",
      "glyph",
      "text",
    ]);
    expect(glyphRaws("peace ✌🏽 scotland 🏴󠁧󠁢󠁳󠁣󠁴󠁿 done")).toEqual(["✌🏽", "🏴󠁧󠁢󠁳󠁣󠁴󠁿"]);
  });
});
