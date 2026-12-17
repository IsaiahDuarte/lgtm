/**
 * Career Stats tab (`career-stats.ts`): 100% offline Personal Best tiles (with NEW dots),
 * Act 1/2/3 split times, and last-12 Run History table backed by `CareerRecords`.
 */
import type { GameState } from "../core/state";
import type { CareerRecordsView, PersonalBestKey, RunHistoryRowModel } from "./career-stats-model";
import { buildCareerStatsModel, PB_SPECS } from "./career-stats-model";
import { el, icon, writeClass, writeHidden, writeText } from "./dom";

export { buildCareerStatsModel, EMPTY_CAREER_RECORDS, formatMttr } from "./career-stats-model";
export type {
  ActSplitModel,
  CareerRecordsView,
  CareerStatsModel,
  CompletedRunSummary,
  PbTileModel,
  PersonalBestKey,
  PersonalBestsView,
  RunHistoryRowModel,
} from "./career-stats-model";

export interface CareerStatsTab {
  render(
    records: CareerRecordsView,
    state: GameState,
    freshKeys: ReadonlySet<PersonalBestKey>,
  ): void;
}

interface PbNode {
  readonly li: HTMLLIElement;
  readonly val: HTMLSpanElement;
  readonly hint: HTMLSpanElement;
  readonly dot: HTMLSpanElement;
}

interface SplitNode {
  readonly li: HTMLLIElement;
  readonly lbl: HTMLSpanElement;
  readonly dot: HTMLSpanElement;
  readonly val: HTMLSpanElement;
}

function makeHistoryRow(row: RunHistoryRowModel): HTMLTableRowElement {
  const tr = el("tr");
  const td = el("td");
  const cls = row.endingId === "ending_review_true" ? "chip chip-ok" : "chip chip-sense";
  td.append(el("span", cls, row.endingLabel));
  tr.append(
    td,
    el("td", "num", row.clearTime),
    el("td", "num", row.arrText),
    el("td", "num", row.ticketsText),
    el("td", "num", row.incidentsText),
    el("td", "num", row.reviewPctText),
    el("td", "num", row.dateText),
  );
  return tr;
}

function makeSec(heading: string, ...children: HTMLElement[]): HTMLElement {
  const sec = el("section", "career-sec");
  sec.append(el("h3", "career-sec-h", heading), ...children);
  return sec;
}

function buildPbList(): { readonly list: HTMLUListElement; readonly nodes: readonly PbNode[] } {
  const list = el("ul", "pb-grid");
  const nodes = PB_SPECS.map((s) => {
    const li = el("li", "pb-tile");
    const val = el("span", "pb-val num", "—");
    const hint = el("span", "pb-hint", s.emptyHint);
    const dot = el("span", "career-new", "NEW");
    dot.hidden = true;
    const txt = el("span", "pb-txt");
    txt.append(el("span", "pb-lbl", s.label), val, hint);
    li.append(icon(s.iconId, "pb-ico"), txt, dot);
    list.append(li);
    return { li, val, hint, dot };
  });
  return { list, nodes };
}

function buildSplitList(): {
  readonly list: HTMLOListElement;
  readonly nodes: readonly SplitNode[];
} {
  const list = el("ol", "split-list");
  const nodes = [1, 2, 3].map(() => {
    const li = el("li", "split-row");
    const lbl = el("span", "split-lbl");
    const dot = el("span", "career-new", "NEW");
    dot.hidden = true;
    const val = el("span", "split-val num", "—");
    li.append(lbl, dot, val);
    list.append(li);
    return { li, lbl, dot, val };
  });
  return { list, nodes };
}

function buildHistoryWrap(): {
  readonly wrap: HTMLDivElement;
  readonly body: HTMLTableSectionElement;
} {
  const wrap = el("div", "run-table-wrap");
  wrap.tabIndex = 0;
  wrap.setAttribute("role", "region");
  wrap.setAttribute("aria-label", "Run history");
  const table = el("table", "run-table");
  const tr = el("tr");
  for (const col of ["Ending", "Time", "ARR", "Tickets", "Inc.", "Rev%", "Date"]) {
    const th = el("th", "", col);
    th.scope = "col";
    tr.append(th);
  }
  const thead = el("thead");
  thead.append(tr);
  const body = el("tbody");
  table.append(thead, body);
  wrap.append(table);
  return { wrap, body };
}

class StatsTabController implements CareerStatsTab {
  private readonly pbNodes: readonly PbNode[];
  private readonly splitNodes: readonly SplitNode[];
  private readonly histWrap: HTMLDivElement;
  private readonly histBody: HTMLTableSectionElement;
  private readonly histEmpty = el(
    "p",
    "career-empty",
    "No completed runs yet. Finish Act 3 to log your first V1 run.",
  );
  private lastHistSig = "";

  constructor(panel: HTMLElement) {
    const pbs = buildPbList();
    const splits = buildSplitList();
    const hist = buildHistoryWrap();
    this.pbNodes = pbs.nodes;
    this.splitNodes = splits.nodes;
    this.histWrap = hist.wrap;
    this.histBody = hist.body;
    panel.append(
      makeSec("Personal bests", pbs.list),
      makeSec("Act splits", splits.list),
      makeSec("Run history (last 12)", this.histWrap, this.histEmpty),
    );
  }

  render(
    records: CareerRecordsView,
    state: GameState,
    freshKeys: ReadonlySet<PersonalBestKey>,
  ): void {
    const m = buildCareerStatsModel(records, state, freshKeys);
    m.pbTiles.forEach((t, i) => {
      const n = this.pbNodes[i];
      if (!n) return;
      writeText(n.val, t.value);
      writeHidden(n.hint, t.hasValue);
      writeHidden(n.dot, !t.isNew);
      writeClass(n.li, "is-empty", !t.hasValue);
      writeClass(n.li, "is-new", t.isNew);
    });
    m.actSplits.forEach((s, i) => {
      const n = this.splitNodes[i];
      if (!n) return;
      writeText(n.lbl, s.label);
      writeText(n.val, s.value);
      writeHidden(n.dot, !s.isNew);
      writeClass(n.li, "is-empty", !s.hasValue);
    });
    const sig = m.runHistory.map((r) => `${r.endingId}:${r.clearTime}:${r.arrText}`).join("|");
    if (sig === this.lastHistSig) return;
    this.lastHistSig = sig;
    this.histBody.replaceChildren(...m.runHistory.map(makeHistoryRow));
    writeHidden(this.histWrap, m.runHistory.length === 0);
    writeHidden(this.histEmpty, m.runHistory.length > 0);
  }
}

/** Creates the offline Career Stats tab inside `panel`. */
export function createCareerStatsTab(panel: HTMLElement): CareerStatsTab {
  return new StatsTabController(panel);
}
