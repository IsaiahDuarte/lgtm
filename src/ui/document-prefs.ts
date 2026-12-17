/** Device presentation hooks the design tokens read from `<html>` (tokens.css section header). */
export interface DocumentPrefs {
  readonly theme: "dark" | "light";
  readonly largeText: boolean;
  readonly reducedMotion: boolean;
}

/**
 * Writes the token hooks on the root element: `data-theme`, `data-text-scale="large"` and
 * `data-reduced-motion="true"`. Call at boot and whenever a setting changes.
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
}

/** True when the OS asks for reduced motion (combine with the in-game toggle). */
export function prefersReducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}
