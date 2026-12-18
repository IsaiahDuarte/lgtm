/**
 * The Audit takeover pane (Spot-the-Secret): the realistic config/code lines as 44px tappable rows.
 * Tapping a line dispatches `BossTapLine`; a scrub flashes and redacts the row (`[REDACTED]` + its
 * secret label), a wrong tap flashes a `−2s` miss cue. Styling reads only `line.scrubbed` (never
 * `isSecret`), so nothing hints at an unscrubbed secret.
 */
import { getActBoss } from "../core/content/act23/bosses-endings";
import type { BossSecretLine } from "../core/domain-types";
import type { DomainEvent } from "../core/events";
import type { GameState } from "../core/state";
import { button, el, srOnly, writeAttr, writeStyle, writeText } from "./dom";
import type { CodeLineRenderer, TakeoverPane } from "./takeover-types";
import type { UiContext } from "./view";

/** How long a scrub / miss cue stays on its row. */
const CUE_MS = 900;

interface AuditRow {
  readonly button: HTMLButtonElement;
  readonly badge: HTMLSpanElement;
  readonly state: HTMLSpanElement;
}

function buildRow(line: BossSecretLine, renderCode: CodeLineRenderer, onTap: () => void): AuditRow {
  const row = button("audit-line");
  row.dataset["line"] = String(line.index);
  const no = el("span", "no num", String(line.index + 1));
  no.setAttribute("aria-hidden", "true");
  const code = renderCode(line.code);
  code.classList.add("audit-code");
  const badge = el("span", "audit-badge num");
  const miss = el("span", "audit-miss num", "−2s");
  miss.setAttribute("aria-hidden", "true");
  const state = srOnly();
  row.append(no, code, badge, miss, state);
  row.addEventListener("click", () => {
    if (row.getAttribute("aria-disabled") !== "true") onTap();
  });
  return { button: row, badge, state };
}

function flash(row: AuditRow | undefined, className: string, timers: Map<Element, number>): void {
  if (!row) return;
  const node = row.button;
  node.classList.remove(className);
  node.getBoundingClientRect();
  node.classList.add(className);
  window.clearTimeout(timers.get(node));
  timers.set(
    node,
    window.setTimeout(() => {
      timers.delete(node);
      node.classList.remove(className);
    }, CUE_MS),
  );
}

function renderRow(row: AuditRow, line: BossSecretLine): void {
  writeAttr(row.button, "data-scrubbed", line.scrubbed ? "true" : null);
  writeAttr(row.button, "aria-disabled", line.scrubbed ? "true" : null);
  writeText(row.badge, line.scrubbed ? `[REDACTED] ${line.secretLabel ?? ""}`.trim() : "");
  writeText(row.state, line.scrubbed ? ", redacted" : "");
}

class AuditPane implements TakeoverPane {
  readonly element = el("section", "tk-pane tk-audit");
  private readonly lede = el("p", "tk-lede");
  private readonly progress = el("span", "tk-progress num");
  private readonly meter = el("span", "meter meter-boss");
  private readonly list = el("ol", "audit-lines");
  private readonly timers = new Map<Element, number>();
  private rows: AuditRow[] = [];
  private sig = "";

  constructor(
    private readonly ctx: UiContext,
    private readonly renderCode: CodeLineRenderer,
  ) {
    const head = el("div", "tk-audit-head");
    this.meter.setAttribute("aria-hidden", "true");
    head.append(this.progress, this.meter);
    this.list.setAttribute("aria-label", "Config lines: tap the ones that leak a secret");
    this.element.append(this.lede, head, this.list);
  }

  update(state: GameState, events: readonly DomainEvent[]): void {
    const boss = state.boss;
    const lines = boss?.secretLines;
    if (boss === null || lines === undefined) return;
    writeText(this.lede, getActBoss(boss.bossId)?.subtitle ?? "");
    this.sync(lines, boss.bossId);
    const scrubbed = lines.filter((line) => line.scrubbed).length;
    writeText(this.progress, `${String(scrubbed)}/${String(boss.target)} secrets scrubbed`);
    writeStyle(this.meter, "--p", (scrubbed / Math.max(1, boss.target)).toFixed(3));
    lines.forEach((line, index) => {
      const row = this.rows[index];
      if (row) renderRow(row, line);
    });
    for (const event of events) {
      if (event.type === "BossSecretScrubbed")
        flash(this.rows[event.lineIndex], "is-scrub", this.timers);
      if (event.type === "BossLineMiss") flash(this.rows[event.lineIndex], "is-miss", this.timers);
    }
  }

  destroy(): void {
    this.clearTimers();
    this.rows = [];
  }

  private clearTimers(): void {
    for (const id of this.timers.values()) window.clearTimeout(id);
    this.timers.clear();
  }

  private sync(lines: readonly BossSecretLine[], bossId: string): void {
    const next = `${bossId}:${lines.map((line) => line.code).join("\n")}`;
    if (next === this.sig) return;
    this.sig = next;
    this.clearTimers();
    this.rows = lines.map((line) =>
      buildRow(line, this.renderCode, () => {
        this.ctx.dispatch({ type: "BossTapLine", lineIndex: line.index });
      }),
    );
    this.list.replaceChildren(
      ...this.rows.map((row) => {
        const item = el("li");
        item.append(row.button);
        return item;
      }),
    );
  }
}

/** Creates the pane; `renderCode` syntax-highlights each line. */
export function createAuditPane(ctx: UiContext, renderCode: CodeLineRenderer): TakeoverPane {
  return new AuditPane(ctx, renderCode);
}
