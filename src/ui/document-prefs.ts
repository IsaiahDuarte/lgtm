/** Device presentation hooks the design tokens read from `<html>` (tokens.css section header). */
export interface DocumentPrefs {
  readonly theme: "dark" | "light";
  readonly largeText: boolean;
  readonly reducedMotion: boolean;
  readonly keyboardShortcuts?: boolean;
  /** In-game High contrast toggle (`data-contrast="more"`, same hook as prefers-contrast: more). */
  readonly highContrast?: boolean;
}

/**
 * Writes the token hooks on the root element: `data-theme`, `data-text-scale="large"`,
 * `data-reduced-motion="true"`, `data-shortcuts="off"` and `data-contrast="more"`. Call at boot
 * and on setting changes.
 */
export function applyDocumentPrefs(
  prefs: DocumentPrefs,
  root: HTMLElement = document.documentElement,
): void {
  root.dataset["theme"] = prefs.theme;
  if (prefs.largeText) root.dataset["textScale"] = "large";
  else delete root.dataset["textScale"];
  if (prefs.reducedMotion) root.dataset["reducedMotion"] = "true";
  else delete root.dataset["reducedMotion"];
  if (prefs.keyboardShortcuts === false) root.dataset["shortcuts"] = "off";
  else delete root.dataset["shortcuts"];
  if (prefs.highContrast === true) root.dataset["contrast"] = "more";
  else delete root.dataset["contrast"];
  const meta = root.ownerDocument.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  const surface = getComputedStyle(root).getPropertyValue("--bg-surface").trim();
  if (meta && surface) meta.content = surface;
}

/** True when the OS asks for reduced motion (combine with the in-game toggle). */
export function prefersReducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}
