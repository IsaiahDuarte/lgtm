/**
 * Die-cut laptop sticker art (`span.sticker`): a `--sticker-paper` border around a disc tinted
 * from the existing avatar palette, holding the sticker's `stk-*` sprite in `--avatar-ink`. The
 * tilt and tint are deterministic per id, so every sticker always lands on the lid the same way.
 * Rarity rings come from existing tokens (rare = accent ring, legendary = gold ring + glow).
 */
import { getStickerDef } from "../core/content/v6/stickers";
import { el, icon, writeStyle } from "./dom";

/** Avatar palette slots a sticker disc can borrow (each pairs with `--avatar-ink`). */
export const STICKER_TINTS = [
  "dana",
  "priya",
  "marcus",
  "theo",
  "quill",
  "deploy",
  "pager",
  "you",
] as const;

export type StickerTint = (typeof STICKER_TINTS)[number];

/** Largest tilt either way, in degrees (spec §2.6: `--tilt` ∈ [−8, 8]). */
export const STICKER_MAX_TILT_DEG = 8;

const HASH_MULTIPLIER = 31;
const HASH_MODULUS = 2_147_483_647;

function hashId(id: string): number {
  let hash = 7;
  for (let index = 0; index < id.length; index += 1) {
    hash = (hash * HASH_MULTIPLIER + id.charCodeAt(index)) % HASH_MODULUS;
  }
  return hash;
}

/** Deterministic tilt in whole degrees, within ±`STICKER_MAX_TILT_DEG`. */
export function stickerTilt(id: string): number {
  const span = STICKER_MAX_TILT_DEG * 2 + 1;
  return (hashId(id) % span) - STICKER_MAX_TILT_DEG;
}

/** Deterministic avatar tint for the sticker disc. */
export function stickerTint(id: string): StickerTint {
  return STICKER_TINTS[hashId(`${id}:tint`) % STICKER_TINTS.length] ?? "quill";
}

/** Builds one sticker; unknown ids render a blank paper disc rather than throwing. */
export function createStickerArt(id: string, extraClass = ""): HTMLSpanElement {
  const def = getStickerDef(id);
  const art = el("span", extraClass === "" ? "sticker" : `sticker ${extraClass}`);
  art.setAttribute("aria-hidden", "true");
  art.dataset["rarity"] = def?.rarity ?? "common";
  art.dataset["tint"] = stickerTint(id);
  writeStyle(art, "--tilt", String(stickerTilt(id)));
  if (def !== undefined) art.append(icon(def.iconId, "sticker-glyph"));
  return art;
}
