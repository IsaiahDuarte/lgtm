/**
 * Career Stats tab (`career-stats.ts`): Hero PBs (Career ARR · Fastest V1 · Eagle Eye Streak),
 * scannable 6-tile PB grid, Act 1/2/3 split strip + legend, and responsive Run History (compact
 * list on narrow containers, full table at >= 32rem container).
 */
import type { GameState } from "../core/state";
import type {
  CareerRecordsView,
  PbSpec,
  PersonalBestKey,
  RunHistoryRowModel,
} from "./career-stats-model";
import { buildCareerStatsModel, PB_SPECS } from "./career-stats-model";
import { el, icon, writeClass, writeHidden, writeStyle, writeText } from "./dom";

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

const HERO_PB_ORDER: readonly PersonalBestKey[] = ["bestArr", "fastestV1Sec", "bestEagleEyeStreak"];
const HERO_PB_SET: ReadonlySet<PersonalBestKey> = new Set(HERO_PB_ORDER);

interface PbNode {
  readonly key: PersonalBestKey;
  readonly hero: boolean;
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

function makeHistoryTableRow(row: RunHistoryRowModel): HTMLTableRowElement {
  const tr = el("tr");
  const td = el("td");
  td.append(el("span", "chip", row.endingLabel));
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

function makeHistoryListItem(row: RunHistoryRowModel, runNum: number): HTMLLIElement {
  const li = el("li", "run-item");
  const ico = row.endingId === "ending_review_true" ? "crown" : "flame";
  const end = el("span", "run-end");
  end.append(icon(ico, "icon-sm"), el("span", "run-end-txt", row.endingLabel));
  li.append(
    el("span", "run-num num", `#${String(runNum)}`),
    end,
    el("span", "run-arr num", row.arrText),
    el("span", "run-time num", row.clearTime),
  );
  return li;
}

function makeSec(heading: string, ...children: HTMLElement[]): HTMLElement {
  const sec = el("section", "career-sec");
  sec.append(el("h3", "career-sec-h", heading), ...children);
  return sec;
}

function buildOnePbTile(spec: PbSpec, hero: boolean): PbNode {
  const li = el("li", hero ? "pb-tile pb-tile-hero" : "pb-tile");
  const val = el("span", "pb-val num", "—");
  const hint = el("span", "pb-hint", spec.emptyHint);
  const dot = el("span", "badge badge-accent career-new", "NEW PB");
  dot.hidden = true;
  const head = el("span", "pb-head");
  head.append(el("span", "pb-lbl", spec.label), dot);
  const txt = el("span", "pb-txt");
  txt.append(head, val, hint);
  li.append(icon(spec.iconId, "pb-ico"), txt);
  return { key: spec.key, hero, li, val, hint, dot };
}

function buildPbSections() {
  const heroList = el("ul", "pb-hero");
  const gridList = el("ul", "pb-grid");
  const pendingList = el("ul", "pb-pending-list");
  const pendingWrap = el("div", "pb-pending");
  pendingWrap.append(el("h4", "pb-pending-h", "Still to earn"), pendingList);
  const byKey = new Map<PersonalBestKey, PbNode>();
  const specMap = new Map(PB_SPECS.map((s) => [s.key, s]));
  for (const key of HERO_PB_ORDER) {
    const spec = specMap.get(key);
    if (!spec) continue;
    const node = buildOnePbTile(spec, true);
    heroList.append(node.li);
    byKey.set(key, node);
  }
  for (const spec of PB_SPECS) {
    if (HERO_PB_SET.has(spec.key)) continue;
    const node = buildOnePbTile(spec, false);
    gridList.append(node.li);
    byKey.set(spec.key, node);
  }
  return { heroList, gridList, pendingWrap, pendingList, byKey };
}

function buildSplits() {
  const strip = el("div", "split-strip");
  strip.setAttribute("aria-hidden", "true");
  strip.hidden = true;
  const segs = ([1, 2, 3] as const).map((act) => {
    const seg = el("span", "split-seg");
    seg.dataset["act"] = String(act);
    strip.append(seg);
    return seg;
  });
  const list = el("ol", "split-list");
  const nodes: SplitNode[] = [1, 2, 3].map(() => {
    const li = el("li", "split-row");
    const lbl = el("span", "split-lbl");
    const dot = el("span", "badge badge-accent career-new", "NEW PB");
    dot.hidden = true;
    const val = el("span", "split-val num", "—");
    li.append(lbl, dot, val);
    list.append(li);
    return { li, lbl, dot, val };
  });
  return { strip, segs, list, nodes };
}

function buildHistoryNodes() {
  const runList = el("ol", "run-list");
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
  return { runList, wrap, body };
}

function updateSplitStrip(
  strip: HTMLDivElement,
  segs: readonly HTMLSpanElement[],
  records: CareerRecordsView,
): void {
  const p = records.personalBests;
  const secs: readonly [number, number, number] = [
    p.fastestAct1Sec ?? 0,
    p.bestAct2Sec ?? 0,
    p.bestAct3Sec ?? 0,
  ];
  const total = secs[0] + secs[1] + secs[2];
  writeHidden(strip, total <= 0);
  if (total <= 0) return;
  segs.forEach((seg, i) => {
    const sec = secs[i] ?? 0;
    writeStyle(seg, "flex-grow", sec > 0 ? sec.toFixed(1) : "0");
    writeHidden(seg, sec <= 0);
  });
}

class StatsTabController implements CareerStatsTab {
  private readonly heroList: HTMLUListElement;
  private readonly gridList: HTMLUListElement;
  private readonly pendingWrap: HTMLDivElement;
  private readonly pendingList: HTMLUListElement;
  private readonly pbByKey: ReadonlyMap<PersonalBestKey, PbNode>;
  private readonly splitStrip: HTMLDivElement;
  private readonly splitSegs: readonly HTMLSpanElement[];
  private readonly splitNodes: readonly SplitNode[];
  private readonly runList: HTMLOListElement;
  private readonly histWrap: HTMLDivElement;
  private readonly histBody: HTMLTableSectionElement;
  private readonly histEmpty = el(
    "p",
    "career-empty",
    "No completed runs yet. Finish Act 3 to log your first V1 run.",
  );
  private lastHistSig = "";

  constructor(panel: HTMLElement) {
    const pbs = buildPbSections();
    const splits = buildSplits();
    const hist = buildHistoryNodes();
    this.heroList = pbs.heroList;
    this.gridList = pbs.gridList;
    this.pendingWrap = pbs.pendingWrap;
    this.pendingList = pbs.pendingList;
    this.pbByKey = pbs.byKey;
    this.splitStrip = splits.strip;
    this.splitSegs = splits.segs;
    this.splitNodes = splits.nodes;
    this.runList = hist.runList;
    this.histWrap = hist.wrap;
    this.histBody = hist.body;
    panel.append(
      makeSec("Personal bests", pbs.heroList, pbs.gridList, pbs.pendingWrap),
      makeSec("Act splits", splits.strip, splits.list),
      makeSec("Recent runs", this.runList, this.histWrap, this.histEmpty),
    );
  }

  render(
    records: CareerRecordsView,
    state: GameState,
    freshKeys: ReadonlySet<PersonalBestKey>,
  ): void {
    const m = buildCareerStatsModel(records, state, freshKeys);
    for (const t of m.pbTiles) {
      const n = this.pbByKey.get(t.key);
      if (!n) continue;
      writeText(n.val, t.value);
      writeHidden(n.hint, t.hasValue);
      writeHidden(n.dot, !t.isNew);
      writeClass(n.li, "is-empty", !t.hasValue);
      writeClass(n.li, "is-new", t.isNew);
      const target = this.pbTargetList(t.hasValue, n.hero);
      if (n.li.parentElement !== target) target.append(n.li);
    }
    writeHidden(this.heroList, this.heroList.childElementCount === 0);
    writeHidden(this.gridList, this.gridList.childElementCount === 0);
    writeHidden(this.pendingWrap, this.pendingList.childElementCount === 0);
    updateSplitStrip(this.splitStrip, this.splitSegs, records);
    m.actSplits.forEach((s, i) => {
      const n = this.splitNodes[i];
      if (!n) return;
      writeText(n.lbl, s.label);
      writeText(n.val, s.value);
      writeHidden(n.dot, !s.isNew);
      writeClass(n.li, "is-empty", !s.hasValue);
    });
    this.renderHistory(m.runHistory);
  }

  private pbTargetList(hasValue: boolean, isHero: boolean): HTMLUListElement {
    if (!hasValue) return this.pendingList;
    return isHero ? this.heroList : this.gridList;
  }

  private renderHistory(rows: readonly RunHistoryRowModel[]): void {
    const sig = rows.map((r) => `${r.endingId}:${r.clearTime}:${r.arrText}`).join("|");
    if (sig === this.lastHistSig) return;
    this.lastHistSig = sig;
    const total = rows.length;
    this.runList.replaceChildren(...rows.map((r, i) => makeHistoryListItem(r, total - i)));
    this.histBody.replaceChildren(...rows.map(makeHistoryTableRow));
    writeHidden(this.runList, total === 0);
    writeHidden(this.histWrap, total === 0);
    writeHidden(this.histEmpty, total > 0);
  }
}

/** Creates the offline Career Stats tab inside `panel`. */
export function createCareerStatsTab(panel: HTMLElement): CareerStatsTab {
  return new StatsTabController(panel);
}
