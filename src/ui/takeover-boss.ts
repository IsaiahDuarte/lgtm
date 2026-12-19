/**
 * Generic Act boss takeover pane (Quarter-end Demo, The Big Migration, The 3 am Sev-1, Launch Day):
 * the boss's flavor line, a big progress bar, and a live vertical stage checklist showing completed,
 * active (with live mono failure log), and locked stages. The dock's single chunky action
 * (`TriggerBossAction`, Space) is the whole verb.
 */
import { getActBoss } from "../core/content/act23/bosses-endings";
import type { ActiveBossState, BossMinigameKind } from "../core/domain-types";
import type { GameState } from "../core/state";
import { el, icon, writeAttr, writeHidden, writeStyle, writeText } from "./dom";
import { formatNumber } from "./format";
import type { TakeoverPane } from "./takeover-types";

export type BossStageState = "done" | "active" | "locked";

export interface BossStageItem {
  readonly stage: number;
  readonly title: string;
  readonly state: BossStageState;
  readonly statusText: string;
  readonly logLine: string | null;
}

interface BossStageCopy {
  readonly title: string;
  readonly log: string;
}

const STAGE_COPY: Readonly<Record<BossMinigameKind, readonly BossStageCopy[]>> = {
  multi_stage_sev1: [
    {
      title: "DB failover",
      log: "ERR [claims-api] 03:12 primary pool exhausted — returning 5-7-5 haikus",
    },
    {
      title: "Flush bad cache",
      log: "WARN [redis] stale haiku payload pinned across 14 edge nodes",
    },
    {
      title: "Drain pager queue",
      log: "ERR [pagerbell] 47 alerts queued · on-call coffee critically low",
    },
  ],
  live_demo_sprint: [
    {
      title: "Patch login flow",
      log: "DEMO [slide-04] Marcus: 'just refreshing the staging link now...'",
    },
    {
      title: "Stabilize dashboard",
      log: "WARN [charts] board screen-share hit timeout on Q4 ARR",
    },
    {
      title: "Ship live polish",
      log: "INFO [deploy] pushing hot build to demo.bluefin.internal",
    },
  ],
  merge_conflict_gauntlet: [
    {
      title: "Rebase auth core",
      log: "CONFLICT (content): Merge conflict in src/auth/session.ts",
    },
    {
      title: "Unblock SSO tokens",
      log: "CONFLICT (content): Merge conflict in src/auth/sso-jwt.ts",
    },
    {
      title: "Fix RBAC guards",
      log: "CONFLICT (content): Merge conflict in src/auth/guards.ts",
    },
    {
      title: "Green main CI",
      log: "CI [migration] 4 branches rebased · verifying integration suite",
    },
  ],
  launch_day_traffic: [
    {
      title: "Spin up edge pods",
      log: "ALERT [ingress] 20x Hacker Feed spike · p99 climbing past 4.2s",
    },
    {
      title: "Shard plant DB",
      log: "WARN [postgres] read replica lag 18s on /api/plants/water",
    },
    {
      title: "Warm CDN cache",
      log: "INFO [cdn] cache miss storm 84% · pre-warming landing bundle",
    },
    {
      title: "Hold front page",
      log: "OK [autoscale] traffic stabilizing · Sprout #1 on Hacker Feed",
    },
  ],
  the_pr_finale: [
    {
      title: "Audit lockfiles",
      log: "DIFF package-lock.json (+88,417 −88,101) · checking checksums",
    },
    {
      title: "Review core plants",
      log: "DIFF src/plants/everything.ts (+12,044) · tracing edge cases",
    },
    {
      title: "Check launch UI",
      log: "DIFF src/app/launch.tsx (+4,812) · verifying fallback paths",
    },
    {
      title: "Contain agent loop",
      log: "DIFF src/ai/agent-agent-agent.ts · capping recursion depth",
    },
    {
      title: "Sign off infra",
      log: "DIFF infra/main.tf (+640) · locking prod permissions",
    },
  ],
  audit_secret_hunt: [
    {
      title: "Scan config files",
      log: "SCAN [audit] inspecting environment secrets before SOC 2 pull",
    },
  ],
};

function stageCopyFor(kind: BossMinigameKind, index: number): BossStageCopy {
  const list = STAGE_COPY[kind];
  const item = list[index];
  if (item !== undefined) return item;
  const num = String(index + 1);
  return { title: `Stage ${num}`, log: `WARN [boss] resolving stage ${num} failure` };
}

function stageState(stage: number, boss: ActiveBossState): BossStageState {
  if (stage < boss.stage || boss.progress >= boss.target) return "done";
  if (stage === boss.stage) return "active";
  return "locked";
}

function stageStatusText(state: BossStageState, boss: ActiveBossState): string {
  if (state === "done") return "Done";
  if (state === "active") return `${formatNumber(boss.progress)}/${formatNumber(boss.target)}`;
  return "Locked";
}

/** Pure vertical checklist model for the active boss encounter. */
export function bossStageItems(boss: ActiveBossState): readonly BossStageItem[] {
  const count = Math.max(1, boss.totalStages);
  const items: BossStageItem[] = [];
  for (let index = 0; index < count; index += 1) {
    const stage = index + 1;
    const copy = stageCopyFor(boss.minigameKind, index);
    const state = stageState(stage, boss);
    items.push({
      stage,
      title: `Stage ${String(stage)} · ${copy.title}`,
      state,
      statusText: stageStatusText(state, boss),
      logLine: state === "active" ? copy.log : null,
    });
  }
  return items;
}

interface StageRowNodes {
  readonly item: HTMLLIElement;
  readonly title: HTMLSpanElement;
  readonly status: HTMLSpanElement;
  readonly log: HTMLElement;
}

function buildStageRow(): StageRowNodes {
  const item = el("li", "tk-stage");
  const row = el("div", "tk-stage-row");
  const ico = el("span", "tk-stage-ico");
  ico.setAttribute("aria-hidden", "true");
  ico.append(
    icon("check", "icon-xs tk-ico-done"),
    icon("arrow-right", "icon-xs tk-ico-active"),
    icon("lock", "icon-xs tk-ico-locked"),
  );
  const title = el("span", "tk-stage-title");
  const status = el("span", "tk-stage-status num");
  row.append(ico, title, status);
  const log = el("code", "tk-boss-log mono");
  log.hidden = true;
  item.append(row, log);
  return { item, title, status, log };
}

function syncStageRow(nodes: StageRowNodes, spec: BossStageItem): void {
  writeAttr(nodes.item, "data-state", spec.state);
  writeText(nodes.title, spec.title);
  writeText(nodes.status, spec.statusText);
  writeHidden(nodes.log, spec.logLine === null);
  writeText(nodes.log, spec.logLine ?? "");
}

function buildBossChrome() {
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
  const stages = el("ol", "tk-stages");
  stages.setAttribute("aria-label", "Boss stages");
  return { hero, name, lede, hp, stage, count, bar, stages };
}

/** Creates the generic boss pane. */
export function createBossPane(): TakeoverPane {
  const element = el("section", "tk-pane tk-boss");
  const ui = buildBossChrome();
  element.append(ui.hero, ui.hp, ui.stages);
  let rows: StageRowNodes[] = [];
  let stageSig = "";
  return {
    element,
    update(state: GameState) {
      const boss = state.boss;
      if (boss === null) return;
      const def = getActBoss(boss.bossId);
      writeText(ui.name, def?.name ?? "Boss");
      writeText(ui.lede, def?.subtitle ?? "");
      writeText(ui.stage, `Stage ${String(boss.stage)}/${String(boss.totalStages)}`);
      writeText(ui.count, `${formatNumber(boss.progress)} / ${formatNumber(boss.target)}`);
      const ratio = Math.min(1, Math.max(0, boss.progress / Math.max(1, boss.target)));
      writeStyle(ui.bar, "--p", ratio.toFixed(3));
      writeAttr(ui.bar, "aria-valuemax", String(boss.target));
      writeAttr(ui.bar, "aria-valuenow", String(boss.progress));
      writeAttr(ui.bar, "aria-label", `${def?.name ?? "Boss"} progress`);
      const items = bossStageItems(boss);
      const nextSig = `${boss.bossId}:${String(items.length)}`;
      if (nextSig !== stageSig) {
        stageSig = nextSig;
        rows = items.map(() => buildStageRow());
        ui.stages.replaceChildren(...rows.map((row) => row.item));
      }
      items.forEach((spec, index) => {
        const row = rows[index];
        if (row) syncStageRow(row, spec);
      });
    },
  };
}
