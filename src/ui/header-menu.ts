/**
 * Header ⚙ menu: one icon button that opens a small popover with Settings, Career & Trophies and
 * How to play. Closes on item click, Escape, or a pointer-down outside. A dot on the gear mirrors
 * the unread-trophy dot so new badges are still discoverable.
 */
import { button, el, icon, writeAttr, writeHidden } from "./dom";

/** One menu entry. */
export interface HeaderMenuItem {
  readonly label: string;
  readonly iconId: string;
  readonly onSelect: (opener: HTMLElement) => void;
}

/** Menu handle used by the header view. */
export interface HeaderMenu {
  readonly root: HTMLDivElement;
  /** Shows the attention dot on the gear and on the given item. */
  setDot(itemIndex: number, on: boolean): void;
  destroy(): void;
}

let menuSeq = 0;

function dotNode(className: string): HTMLSpanElement {
  const dot = el("span", className);
  dot.hidden = true;
  dot.setAttribute("aria-hidden", "true");
  return dot;
}

function buildGear(menuId: string) {
  const gear = button("icon-btn hdr-gear");
  gear.setAttribute("aria-label", "Menu");
  gear.setAttribute("aria-haspopup", "menu");
  gear.setAttribute("aria-expanded", "false");
  gear.setAttribute("aria-controls", menuId);
  const gearDot = dotNode("hdr-dot");
  gear.append(icon("settings"), gearDot);
  return { gear, gearDot };
}

class HeaderMenuController implements HeaderMenu {
  readonly root = el("div", "hdr-menu-wrap");
  private readonly menu = el("div", "hdr-menu");
  private readonly gear: HTMLButtonElement;
  private readonly gearDot: HTMLSpanElement;
  private readonly dots: HTMLSpanElement[] = [];

  constructor(items: readonly HeaderMenuItem[]) {
    menuSeq += 1;
    this.menu.id = `hdr-menu-${String(menuSeq)}`;
    this.menu.setAttribute("role", "menu");
    this.menu.hidden = true;
    ({ gear: this.gear, gearDot: this.gearDot } = buildGear(this.menu.id));
    for (const item of items) this.menu.append(this.buildItem(item));
    this.gear.addEventListener("click", this.onGear);
    document.addEventListener("pointerdown", this.onPointerDown);
    this.root.addEventListener("keydown", this.onKeyDown);
    this.root.append(this.gear, this.menu);
  }

  setDot(itemIndex: number, on: boolean): void {
    const dot = this.dots[itemIndex];
    if (dot) writeHidden(dot, !on);
    const any = this.dots.some((d) => !d.hidden);
    writeHidden(this.gearDot, !any);
    writeAttr(this.gear, "aria-label", any ? "Menu, new badge" : "Menu");
  }

  destroy(): void {
    document.removeEventListener("pointerdown", this.onPointerDown);
    this.root.remove();
  }

  private buildItem(item: HeaderMenuItem): HTMLButtonElement {
    const entry = button("hdr-menu-item");
    entry.setAttribute("role", "menuitem");
    const dot = dotNode("hdr-dot hdr-dot-inline");
    this.dots.push(dot);
    entry.append(icon(item.iconId, "icon-sm"), el("span", "", item.label), dot);
    entry.addEventListener("click", () => {
      this.close(false);
      item.onSelect(this.gear);
    });
    return entry;
  }

  private close(focusGear: boolean): void {
    writeHidden(this.menu, true);
    writeAttr(this.gear, "aria-expanded", "false");
    if (focusGear) this.gear.focus();
  }

  private readonly onGear = (): void => {
    const opening = this.menu.hidden;
    writeHidden(this.menu, !opening);
    writeAttr(this.gear, "aria-expanded", String(opening));
    if (opening) this.menu.querySelector<HTMLButtonElement>(".hdr-menu-item")?.focus();
  };

  private readonly onPointerDown = (event: PointerEvent): void => {
    if (this.menu.hidden) return;
    if (event.target instanceof Node && this.root.contains(event.target)) return;
    this.close(false);
  };

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (event.key !== "Escape" || this.menu.hidden) return;
    event.preventDefault();
    this.close(true);
  };
}

/** Builds the gear button + popover. */
export function createHeaderMenu(items: readonly HeaderMenuItem[]): HeaderMenu {
  return new HeaderMenuController(items);
}
