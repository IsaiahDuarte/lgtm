/**
 * Generic Act boss takeover pane (Quarter-end Demo, The Big Migration, The 3 am Sev-1, Launch Day):
 * the boss's flavor line, a stage chip and one big progress bar. The dock's single chunky action
 * (`TriggerBossAction`, Space) is the whole verb.
 */
import { getActBoss } from "../core/content/act23/bosses-endings";
import type { GameState } from "../core/state";
import { el, icon, writeAttr, writeStyle, writeText } from "./dom";
import { formatNumber } from "./format";
import type { TakeoverPane } from "./takeover-types";

/** Creates the generic boss pane. */
export function createBossPane(): TakeoverPane {
  const element = el("section", "tk-pane tk-boss");
  const hero = el("div", "tk-boss-hero");
  hero.append(icon("boss-shield", "tk-boss-glyph"));
  const name = el("h3", "tk-boss-name");
  const lede = el("p", "tk-lede");
  const text = el("div", "tk-boss-text");
  text.append(name, lede);
  hero.append(text);
  const hp = el("div", "tk-hp");
  const hpHead = el("div", "tk-hp-head");
  const stage = el("span", "chip num");
  const count = el("span", "tk-hp-count num");
  hpHead.append(stage, count);
  const bar = el("span", "tk-hp-bar");
  bar.setAttribute("role", "progressbar");
  bar.setAttribute("aria-valuemin", "0");
  hp.append(hpHead, bar);
  element.append(hero, hp);
  return {
    element,
    update(state: GameState) {
      const boss = state.boss;
      if (boss === null) return;
      const def = getActBoss(boss.bossId);
      writeText(name, def?.name ?? "Boss");
      writeText(lede, def?.subtitle ?? "");
      writeText(stage, `Stage ${String(boss.stage)}/${String(boss.totalStages)}`);
      writeText(count, `${formatNumber(boss.progress)} / ${formatNumber(boss.target)}`);
      const ratio = Math.min(1, Math.max(0, boss.progress / Math.max(1, boss.target)));
      writeStyle(bar, "--p", ratio.toFixed(3));
      writeAttr(bar, "aria-valuemax", String(boss.target));
      writeAttr(bar, "aria-valuenow", String(boss.progress));
      writeAttr(bar, "aria-label", `${def?.name ?? "Boss"} progress`);
    },
  };
}
