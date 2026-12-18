/**
 * Colour emoji → sprite glyphs. Linux desktops without a colour-emoji font (Omarchy, CI) draw `□` tofu for
 * Squawk reactions and inline emoji, so the UI never prints raw emoji: every emoji renders a full-colour
 * `r-*` sprite glyph (never a monochrome UI icon) with a spoken label, and message text is split into
 * text + glyph segments.
 * Every emoji used in src/core/content is mapped (reaction-icons.test.ts); anything new falls back to the
 * neutral `r-emote` glyph instead of tofu.
 */
import { icon } from "./dom";
import type { SpriteIconId } from "./icon-ids";

export interface ReactionGlyph {
  readonly iconId: SpriteIconId;
  /** Short spoken name for aria-labels and tooltips ("fire", "thumbs up"). */
  readonly label: string;
  /** False when the emoji is not in the table and the neutral fallback is used. */
  readonly known: boolean;
}

/** Normalised emoji (no VS16 / skin tone) → [sprite id, spoken label]. */
const EMOJI_GLYPHS: ReadonlyMap<string, readonly [SpriteIconId, string]> = new Map<
  string,
  readonly [SpriteIconId, string]
>([
  ["💀", ["r-skull", "skull"]],
  ["🔥", ["r-fire", "fire"]],
  ["🚀", ["r-rocket", "rocket"]],
  ["🚢", ["r-rocket", "ship it"]],
  ["👀", ["r-eyes", "eyes"]],
  ["👁", ["r-eyes", "eye"]],
  ["🔍", ["r-eyes", "looking"]],
  ["🎉", ["r-party", "party"]],
  ["🥳", ["r-party", "party face"]],
  ["✨", ["r-sparkles", "sparkles"]],
  ["🌿", ["r-sprout", "herb"]],
  ["🌱", ["r-sprout", "seedling"]],
  ["🌵", ["r-sprout", "cactus"]],
  ["🙏", ["r-pray", "thank you"]],
  ["🙌", ["r-clap", "raised hands"]],
  ["👏", ["r-clap", "clap"]],
  ["📈", ["r-chart", "chart up"]],
  ["📊", ["r-chart", "bar chart"]],
  ["🧠", ["r-brain", "brain"]],
  ["😱", ["r-shock", "scream"]],
  ["😰", ["r-shock", "anxious"]],
  ["😳", ["r-shock", "flushed"]],
  ["😬", ["r-shock", "grimace"]],
  ["🤯", ["r-shock", "mind blown"]],
  ["😂", ["r-laugh", "tears of joy"]],
  ["🤣", ["r-laugh", "rolling laughing"]],
  ["😅", ["r-laugh", "sweat smile"]],
  ["😊", ["r-smile", "smile"]],
  ["😄", ["r-smile", "grin"]],
  ["🙂", ["r-smile", "slight smile"]],
  ["🙃", ["r-smile", "upside-down face"]],
  ["😭", ["r-cry", "sob"]],
  ["😢", ["r-cry", "cry"]],
  ["🥺", ["r-cry", "pleading"]],
  ["❤", ["r-heart", "heart"]],
  ["💙", ["r-heart", "blue heart"]],
  ["💚", ["r-heart", "green heart"]],
  ["💛", ["r-heart", "yellow heart"]],
  ["💜", ["r-heart", "purple heart"]],
  ["💔", ["r-heartbreak", "broken heart"]],
  ["🥀", ["r-heartbreak", "wilted rose"]],
  ["👋", ["r-wave", "wave"]],
  ["👆", ["r-point", "point up"]],
  ["👇", ["r-point", "point down"]],
  ["👉", ["r-point", "point right"]],
  ["💯", ["r-100", "hundred"]],
  ["🤖", ["r-bot", "robot"]],
  ["🐈", ["r-cat", "cat"]],
  ["🐱", ["r-cat", "cat"]],
  ["🐕", ["r-paw", "dog"]],
  ["🐶", ["r-paw", "dog"]],
  ["🐴", ["r-paw", "horse"]],
  ["🐝", ["r-paw", "bee"]],
  ["📜", ["r-note", "scroll"]],
  ["📝", ["r-note", "memo"]],
  ["📋", ["r-note", "clipboard"]],
  ["📅", ["r-note", "calendar"]],
  ["🗓", ["r-note", "calendar"]],
  ["🏆", ["r-win", "winner"]],
  ["🏁", ["r-win", "finish line"]],
  ["🪨", ["r-rock", "rock"]],
  ["🍿", ["r-popcorn", "popcorn"]],
  ["⚔", ["r-swords", "swords"]],
  ["👍", ["r-thumbs", "thumbs up"]],
  ["✅", ["r-ok", "done"]],
  ["🟢", ["r-ok", "green light"]],
  ["📣", ["r-megaphone", "announcement"]],
  ["📢", ["r-megaphone", "announcement"]],
  ["📬", ["r-inbox", "mailbox"]],
  ["📦", ["r-inbox", "package"]],
  ["🎧", ["r-headphones", "headphones"]],
  ["🔑", ["r-key", "key"]],
  ["☕", ["r-coffee", "coffee"]],
  ["⚡", ["r-zap", "zap"]],
  ["🐛", ["r-bug", "bug"]],
  ["🔴", ["r-red", "red alert"]],
  ["⚠", ["r-warn", "warning"]],
  ["🚨", ["r-siren", "siren"]],
  ["🟡", ["r-yellow", "pending"]],
  ["⏳", ["r-hourglass", "waiting"]],
  ["🔔", ["r-bell", "bell"]],
  ["💻", ["r-laptop", "laptop"]],
  ["🌙", ["r-moon", "moon"]],
]);

/** The neutral glyph for an emoji not in the table (never tofu, never a misleading picture). */
export const FALLBACK_REACTION_GLYPH: ReactionGlyph = {
  iconId: "r-emote",
  label: "reaction",
  known: false,
};

/** One emoji (with optional VS16, skin tone, ZWJ joins and tag sequences) or a flag pair. */
const EMOJI_PATTERN =
  /\p{Regional_Indicator}{2}|(?:(?!\p{Emoji_Modifier})\p{Emoji_Presentation}|\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier}))\p{Emoji_Modifier}?(?:\u200D(?:\p{Emoji_Presentation}|\p{Extended_Pictographic}\uFE0F?)\p{Emoji_Modifier}?)*(?:[\u{E0020}-\u{E007E}]+\u{E007F})?\uFE0F?/gu;

/** Strips presentation selectors and skin-tone modifiers so `❤️` and `❤` share one key. */
export function normalizeEmoji(raw: string): string {
  return raw.replace(/\uFE0E|\uFE0F|\p{Emoji_Modifier}/gu, "").trim();
}

/** Pure lookup: the sprite glyph and spoken label for one reaction key or emoji. */
export function reactionGlyph(raw: string): ReactionGlyph {
  const entry = EMOJI_GLYPHS.get(normalizeEmoji(raw));
  if (!entry) return FALLBACK_REACTION_GLYPH;
  const [iconId, label] = entry;
  return { iconId, label, known: true };
}

/** Accessible name for a reaction chip: "fire, 3 reactions". */
export function reactionAriaLabel(raw: string, count: number): string {
  const noun = count === 1 ? "reaction" : "reactions";
  return `${reactionGlyph(raw).label}, ${String(count)} ${noun}`;
}

/** Renders the reaction's sprite icon (aria-hidden; label the chip with `reactionAriaLabel`). */
export function renderReactionGlyph(raw: string, extraClass = "icon-sm"): SVGSVGElement {
  const glyph = reactionGlyph(raw);
  const svg = icon(glyph.iconId, `react-glyph ${extraClass}`.trim());
  svg.dataset["reaction"] = glyph.iconId;
  return svg;
}

export type GlyphSegment =
  | { readonly kind: "text"; readonly text: string }
  | { readonly kind: "glyph"; readonly raw: string; readonly glyph: ReactionGlyph };

/** Splits message text into plain-text runs and emoji glyphs, so a renderer can swap emoji for icons. */
export function splitEmojiText(text: string): readonly GlyphSegment[] {
  const segments: GlyphSegment[] = [];
  let cursor = 0;
  for (const match of text.matchAll(EMOJI_PATTERN)) {
    const start = match.index;
    if (start > cursor) segments.push({ kind: "text", text: text.slice(cursor, start) });
    segments.push({ kind: "glyph", raw: match[0], glyph: reactionGlyph(match[0]) });
    cursor = start + match[0].length;
  }
  if (cursor < text.length) segments.push({ kind: "text", text: text.slice(cursor) });
  return segments;
}

/** Appends `text` to `parent`, swapping every emoji for its sprite glyph (zero tofu). */
export function appendEmojiText(parent: Element, text: string): void {
  for (const segment of splitEmojiText(text)) {
    if (segment.kind === "text") {
      parent.append(document.createTextNode(segment.text));
      continue;
    }
    const svg = renderReactionGlyph(segment.raw, "icon-inline");
    svg.removeAttribute("aria-hidden");
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", segment.glyph.label);
    parent.append(svg);
  }
}
