/**
 * Guarded DOM writes (engineering.md §9): every write remembers the last value it applied to a node
 * and touches the DOM only when the value actually changes, so an idle frame costs 0 mutations.
 * All dynamic CSS goes through CSSOM `style.setProperty` (never a `style="..."` attribute) for the
 * strict `style-src 'self'` CSP.
 */

const SVG_NS = "http://www.w3.org/2000/svg";
const lastWritten = new WeakMap<Element, Map<string, string>>();

function changed(node: Element, key: string, value: string): boolean {
  let memo = lastWritten.get(node);
  if (!memo) {
    memo = new Map();
    lastWritten.set(node, memo);
  }
  if (memo.get(key) === value) return false;
  memo.set(key, value);
  return true;
}

/** Sets textContent only when it differs from the last write. */
export function writeText(node: Element, text: string): void {
  if (changed(node, "text", text)) node.textContent = text;
}

/** Sets (or removes, for `null`) an attribute only when it differs from the last write. */
export function writeAttr(node: Element, name: string, value: string | null): void {
  if (!changed(node, `attr:${name}`, value ?? "\u0000")) return;
  if (value === null) node.removeAttribute(name);
  else node.setAttribute(name, value);
}

/** Toggles a class only when its state differs from the last write. */
export function writeClass(node: Element, className: string, isOn: boolean): void {
  if (changed(node, `class:${className}`, isOn ? "1" : "0")) node.classList.toggle(className, isOn);
}

/** Sets a CSS custom property / style property through CSSOM only when it changed. */
export function writeStyle(node: HTMLElement | SVGElement, property: string, value: string): void {
  if (changed(node, `style:${property}`, value)) node.style.setProperty(property, value);
}

/** Shows or hides a node via the `hidden` attribute only when it changed. */
export function writeHidden(node: HTMLElement, isHidden: boolean): void {
  if (changed(node, "hidden", isHidden ? "1" : "0")) node.hidden = isHidden;
}

/** Sets a form control's value / disabled state only when it changed. */
export function writeDisabled(
  node: HTMLButtonElement | HTMLInputElement,
  isDisabled: boolean,
): void {
  if (changed(node, "disabled", isDisabled ? "1" : "0")) node.disabled = isDisabled;
}

/** Creates an HTML element with an optional class list and text. */
export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className = "",
  text = "",
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

/** Creates a `<button type="button">` with a class list and optional visible text. */
export function button(className: string, text = ""): HTMLButtonElement {
  const node = el("button", className, text);
  node.type = "button";
  return node;
}

/** Creates a decorative `<svg class="icon"><use href="#i-…"/></svg>` from the shared sprite. */
export function icon(id: string, extraClass = ""): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("class", extraClass ? `icon ${extraClass}` : "icon");
  svg.setAttribute("aria-hidden", "true");
  const use = document.createElementNS(SVG_NS, "use");
  use.setAttribute("href", `#i-${id}`);
  svg.append(use);
  return svg;
}

/** Creates a visually hidden span for screen-reader-only text (badge counts, state). */
export function srOnly(text = ""): HTMLSpanElement {
  return el("span", "sr-only", text);
}

/** True when a global shortcut should be ignored (shortcuts disabled, field focus, modifier chords, open dialog). */
export function shouldIgnoreShortcut(event: KeyboardEvent): boolean {
  if (document.documentElement.dataset["shortcuts"] === "off") return true;
  if (event.ctrlKey || event.metaKey || event.altKey || event.repeat) return true;
  if (document.querySelector("dialog[open]")) return true;
  const target = event.target;
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  return ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
}
