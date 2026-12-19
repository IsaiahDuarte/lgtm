/**
 * DOM builders for one quiet, full-row tappable upgrade (`li.upg > button.upg-card`): the upgrade's
 * `upg-*` icon · name (+ `New mechanic` tag) over ONE plain effect line (or a lock line) · a subtle
 * `3/15` level and ETA · a `.tactile-sm` price pill (solid face when affordable; an outline with a
 * saving-up fill otherwise). Tapping is wired by the panel (hold repeats).
 */
import { button, el, icon, writeAttr, writeHidden, writeStyle, writeText } from "./dom";
import { TIER_ICON } from "./icon-ids";
import { upgradeIconId } from "./upgrade-icons";
import type { UpgradeRow } from "./upgrade-model";
import {
  formatEtaShort,
  formatPrice,
  levelBadge,
  plainLockReason,
  upgradeCardLabel,
} from "./upgrades-format";

/** Live card nodes plus the build key they were created for. */
export interface UpgradeRowView {
  readonly key: string;
  readonly element: HTMLLIElement;
  readonly card: HTMLButtonElement;
  readonly eta: HTMLElement;
  readonly nextTag: HTMLSpanElement;
  readonly tierSpeed?: HTMLSpanElement;
  readonly tierWeight?: HTMLSpanElement;
}

/** Key that forces a fresh card node when it changes (buy state, level or price). */
export function upgradeRowKey(row: UpgradeRow): string {
  return `${row.def.id}:${row.status}:${String(row.level)}:${String(row.cost)}`;
}

function buildTitle(row: UpgradeRow): {
  readonly title: HTMLSpanElement;
  readonly nextTag: HTMLSpanElement;
} {
  const title = el("span", "upg-title");
  title.append(el("span", "upg-name", row.name));
  const nextTag = el("span", "upg-next", "NEXT");
  nextTag.hidden = true;
  title.append(nextTag);
  return { title, nextTag };
}

function buildEffect(row: UpgradeRow): {
  readonly node: HTMLSpanElement | null;
  readonly tierSpeed?: HTMLSpanElement;
  readonly tierWeight?: HTMLSpanElement;
} {
  if (row.locked) {
    const lock = el("span", "upg-effect is-locked");
    lock.append(icon("lock"), plainLockReason(row.lockReason));
    return { node: lock };
  }
  if (row.tierMeta !== undefined) {
    const line = el("span", "upg-effect upg-tier-stats");
    const speed = el("span", "upg-tier-speed");
    const tierSpeed = el("span", "num", row.tierMeta.speedText);
    speed.append(icon("upg-speed"), "Speed ", tierSpeed);
    const tierWeight = el("span", "num", row.tierMeta.weightText);
    line.append(speed, " · ", tierWeight);
    return { node: line, tierSpeed, tierWeight };
  }
  return { node: row.effectText ? el("span", "upg-effect", row.effectText) : null };
}

function buildPill(row: UpgradeRow): HTMLSpanElement {
  const pill = el("span", "upg-pill tactile-btn tactile-sm");
  pill.setAttribute("aria-hidden", "true");
  if (row.status === "maxed") {
    pill.append(icon("check"), "Owned");
    return pill;
  }
  if (row.status === "locked") {
    pill.append(icon("lock"));
    return pill;
  }
  pill.append(el("span", "upg-pill-price num", formatPrice(row.cost, row.def.currency)));
  return pill;
}

const UPGRADE_ERA_TAGS: Readonly<Record<string, string>> = {
  extra_org_seat: "Era 3",
  fine_tune_reviewer: "Era 3",
  squad_unlock: "Endless",
};

/** Returns the V9 Era 3 / Endless tag label for a Swarm upgrade row, if applicable. */
export function upgradeEraTag(upgradeId: string): string | undefined {
  return UPGRADE_ERA_TAGS[upgradeId];
}

function buildMeta(row: UpgradeRow, eta: HTMLElement): HTMLSpanElement {
  const meta = el("span", "upg-meta num");
  const eraTag = UPGRADE_ERA_TAGS[row.def.id];
  if (eraTag !== undefined && !row.maxed) {
    meta.append(el("span", "upg-tag", eraTag));
  } else if (row.def.changesPlay && !row.maxed) {
    const tag = el("span", "upg-tag");
    tag.append(icon("new-mechanic"), "New");
    meta.append(tag);
  }
  const badge = levelBadge(row);
  if (badge) meta.append(el("span", row.maxed ? "upg-lv is-max" : "upg-lv", badge));
  if (row.status === "no") meta.append(eta);
  return meta;
}

/** Builds a fresh `li.upg` card for a row (called only when the row key changes). */
export function createUpgradeRowView(row: UpgradeRow): UpgradeRowView {
  const element = el("li", "upg");
  element.dataset["afford"] = row.status === "maxed" ? "no" : row.status;
  if (row.maxed) element.dataset["maxed"] = "true";
  const card = button("upg-card");
  card.dataset["upgradeId"] = row.def.id;
  if (row.status !== "yes") card.setAttribute("aria-disabled", "true");
  const glyph = el("span", row.tierMeta ? "upg-icon upg-icon-tier" : "upg-icon");
  glyph.setAttribute("aria-hidden", "true");
  glyph.append(icon(row.tierMeta ? TIER_ICON[row.tierMeta.role] : upgradeIconId(row.def)));
  const text = el("span", "upg-text");
  const { title, nextTag } = buildTitle(row);
  text.append(title);
  const { node: effect, tierSpeed, tierWeight } = buildEffect(row);
  if (effect) text.append(effect);
  const eta = el("small", "upg-eta");
  card.append(glyph, text, buildMeta(row, eta), buildPill(row));
  element.append(card);
  const view: UpgradeRowView = {
    key: upgradeRowKey(row),
    element,
    card,
    eta,
    nextTag,
    ...(tierSpeed !== undefined ? { tierSpeed } : {}),
    ...(tierWeight !== undefined ? { tierWeight } : {}),
  };
  updateUpgradeRowView(view, row, false);
  return view;
}

/** Guarded per-frame writes: saving-up fill, ETA caption, NEXT marker, live tier stats, aria-label. */
export function updateUpgradeRowView(view: UpgradeRowView, row: UpgradeRow, isNext = false): void {
  writeAttr(view.card, "aria-label", upgradeCardLabel(row));
  writeHidden(view.nextTag, !isNext);
  if (row.tierMeta !== undefined && view.tierSpeed && view.tierWeight) {
    writeText(view.tierSpeed, row.tierMeta.speedText);
    writeText(view.tierWeight, row.tierMeta.weightText);
  }
  if (row.status !== "no") return;
  writeStyle(view.card, "--p", row.progress.toFixed(3));
  const eta = formatEtaShort(row.etaSec);
  writeText(view.eta, eta);
  writeHidden(view.eta, eta === "");
}
