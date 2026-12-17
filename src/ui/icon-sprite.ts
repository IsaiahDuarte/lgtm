import spriteUrl from "./icons.svg?url";

const SPRITE_ID = "lgtm-icon-sprite";

/**
 * Injects the shared icon sprite (`<symbol id="i-*">`) once at boot so every `<use href="#i-…">` resolves.
 * The sprite ships as a hashed, precached SVG asset (not JS) and is fetched same-origin
 * (`connect-src 'self'`); `<use>` references re-resolve once it lands. The sprite root carries
 * `hidden` + `width/height="0"`; base.css hides `svg[hidden]` (CSP-safe, no inline style).
 */
export async function mountIconSprite(doc: Document = document): Promise<void> {
  if (doc.getElementById(SPRITE_ID)) return;
  const markup = await fetch(spriteUrl)
    .then((response) => (response.ok ? response.text() : ""))
    .catch(() => "");
  const root = new DOMParser().parseFromString(markup, "image/svg+xml").documentElement;
  if (!(root instanceof SVGSVGElement) || doc.getElementById(SPRITE_ID)) return;
  const sprite = doc.importNode(root, true);
  sprite.id = SPRITE_ID;
  doc.body.prepend(sprite);
}
