/**
 * Era 3 Swarm Org Map (`div.org-map`, spec §3.3): the editor's stage in the org era. A header with
 * the live ARR sparkline and the Risk Policy bar, then one tile per swarm lane (2 columns on phone,
 * 4 on a wide editor, max 8). Lanes are read-only tiles except the conflict tile (`CONFLICT · tap to
 * resolve` → `onOpenConflict`) and the idle tile (`Idle · Prompt` → `Prompt { laneIndex }`).
 * Tiles are pooled by lane id and rebuilt only when their kind changes. Skips writes outside Era 3.
 */
import type { GameState } from "../core/state";
import { ArrSparkline } from "./arr-sparkline";
import { button, el, icon, writeAttr, writeStyle, writeText } from "./dom";
import { eraFor } from "./era-model";
import { buildLaneTiles } from "./org-lane-model";
import type { LaneTile, LaneTileKind } from "./org-lane-model";
import { RiskPolicyBar } from "./risk-policy-bar";
import type { RenderContext, RenderView } from "./view";

/** Callbacks the composition root hands the org map (the conflict tile opens the takeover). */
export interface OrgMapOptions {
  readonly onOpenConflict: () => void;
}

interface TileNode {
  readonly item: HTMLLIElement;
  readonly kind: LaneTileKind;
  readonly face: HTMLElement;
  readonly iconUse: SVGUseElement | null;
  readonly agent: HTMLSpanElement;
  readonly status: HTMLSpanElement;
  readonly file: HTMLSpanElement;
  readonly bar: HTMLSpanElement;
}

function tileFace(tile: LaneTile, onTap: (tile: LaneTile) => void): HTMLElement {
  if (tile.kind === "lane") return el("div", "lane-face");
  const size = tile.kind === "idle" ? " tactile-sm" : "";
  const face = button(`tactile-btn${size} lane-face lane-btn`);
  face.addEventListener("click", () => {
    onTap(tile);
  });
  return face;
}

function buildTile(tile: LaneTile, onTap: (tile: LaneTile) => void): TileNode {
  const item = el("li", "lane-tile");
  item.dataset["kind"] = tile.kind;
  const face = tileFace(tile, onTap);
  const head = el("span", "lane-head");
  const glyph = icon(tile.iconId, "icon-xs lane-dot");
  const iconUse = glyph.querySelector("use");
  const agent = el("span", "lane-agent");
  const status = el("span", "lane-status");
  head.append(glyph, agent, status);
  const file = el("span", "lane-file");
  const bar = el("span", "lane-bar");
  bar.setAttribute("aria-hidden", "true");
  bar.append(el("i", "lane-fill"));
  face.append(head, file, bar);
  item.append(face);
  return { item, kind: tile.kind, face, iconUse, agent, status, file, bar };
}

function renderTile(node: TileNode, tile: LaneTile): void {
  writeAttr(node.item, "data-tone", tile.tone);
  if (node.iconUse) writeAttr(node.iconUse, "href", `#i-${tile.iconId}`);
  writeText(node.agent, tile.agent);
  writeText(node.status, tile.statusWord);
  writeText(node.file, tile.file);
  writeStyle(node.bar, "--lane-p", tile.progress);
  if (node.face instanceof HTMLButtonElement) writeAttr(node.face, "aria-label", tile.ariaLabel);
  else writeAttr(node.item, "aria-label", tile.ariaLabel);
}

export class OrgMap implements RenderView {
  readonly element = el("div", "org-map");
  private readonly spark = new ArrSparkline();
  private readonly risk: RiskPolicyBar;
  private readonly list = el("ol", "org-tiles");
  private readonly tiles = new Map<string, TileNode>();

  constructor(
    private readonly ctx: RenderContext,
    private readonly options: OrgMapOptions,
  ) {
    this.risk = new RiskPolicyBar(ctx.dispatch);
    const head = el("div", "org-head");
    head.append(this.spark.element, this.risk.element);
    this.list.setAttribute("aria-label", "Swarm lanes");
    this.element.setAttribute("aria-label", "Swarm org map");
    this.element.setAttribute("role", "region");
    this.element.append(head, this.list);
  }

  update(state: GameState): void {
    if (eraFor(state) !== "org") {
      this.spark.reset();
      return;
    }
    this.spark.update(state);
    this.risk.update(state);
    this.sync(buildLaneTiles(state));
  }

  destroy(): void {
    this.tiles.clear();
    this.element.remove();
  }

  /** Keeps one node per lane in lane order; a tile is rebuilt only when its kind changes. */
  private sync(tiles: readonly LaneTile[]): void {
    const keep = new Set(tiles.map((tile) => tile.key));
    for (const [key, node] of this.tiles) {
      if (keep.has(key)) continue;
      node.item.remove();
      this.tiles.delete(key);
    }
    tiles.forEach((tile, index) => {
      let node = this.tiles.get(tile.key);
      if (node?.kind !== tile.kind) {
        const fresh = buildTile(tile, this.onTap);
        if (node) node.item.replaceWith(fresh.item);
        node = fresh;
        this.tiles.set(tile.key, fresh);
      }
      if (this.list.children[index] !== node.item) {
        this.list.insertBefore(node.item, this.list.children[index] ?? null);
      }
      renderTile(node, tile);
    });
  }

  private readonly onTap = (tile: LaneTile): void => {
    if (tile.kind === "conflict") this.options.onOpenConflict();
    if (tile.kind === "idle") this.ctx.dispatch({ type: "Prompt", laneIndex: tile.laneIndex });
  };
}
