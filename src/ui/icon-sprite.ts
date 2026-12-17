import spriteMarkup from "./icons.svg?raw";

const SPRITE_ID = "lgtm-icon-sprite";

/**
 * Injects the shared icon sprite (`<symbol id="i-*">`) once at boot so every `<use href="#i-…">` resolves.
 * The sprite root carries `hidden` + `width/height="0"`; base.css hides `svg[hidden]` (CSP-safe, no inline style).
 */
export function mountIconSprite(doc: Document = document): void {
  if (doc.getElementById(SPRITE_ID)) return;
  const parsed = new DOMParser().parseFromString(spriteMarkup, "image/svg+xml");
  const root = parsed.documentElement;
  if (!(root instanceof SVGSVGElement)) return;
  const sprite = doc.importNode(root, true);
  sprite.id = SPRITE_ID;
  doc.body.prepend(sprite);
}
