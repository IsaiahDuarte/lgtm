/**
 * Era 3 Swarm Org Map (`div.org-map`, spec §3.3 & V9 §7/§8/§9/§10/§11):
 *  - Header: live ARR sparkline + `.org-ctrl` (Squads switcher, Quarterly OKR pill, Playbooks trigger);
 *  - Tile list (`ol.org-tiles`): optional first `li.esc-card` Escalation Queue card spanning all
 *    columns, followed by up to 8 lane/seat tiles (2 columns on phone, 4 on wide editor).
 *    Each tile renders `#i-tier-*` + role icon/badge inside `.lane-meta`; tapping a conflict tile
 *    opens the conflict takeover, tapping a role seat opens the Seat assignment sheet.
 * Skips DOM writes outside Era 3.
 */
import type { GameState } from "../core/state";
import { ArrSparkline } from "./arr-sparkline";
import { button, el, icon, writeAttr, writeHidden, writeStyle, writeText } from "./dom";
import { eraFor } from "./era-model";
import { buildLaneTiles } from "./org-lane-model";
import type { LaneTile, LaneTileKind } from "./org-lane-model";
import { EscalationCard } from "./v9-escalation-card";
import { OrgControls } from "./v9-org-ctrl";
import type { RenderContext, RenderView } from "./view";

/** Callbacks the composition root hands the org map (conflict takeover + V9 sheets/modals). */
export interface OrgMapOptions {
  readonly onOpenConflict: () => void;
  readonly onOpenSeat?: (seatId: string, opener?: HTMLElement | null) => void;
  readonly onOpenPlaybooks?: (opener?: HTMLElement | null) => void;
  readonly onOpenOkr?: (opener?: HTMLElement | null) => void;
}

interface TileNode {
  readonly item: HTMLLIElement;
  readonly kind: LaneTileKind;
  readonly clickableSeat: boolean;
  readonly face: HTMLElement;
  readonly headIconUse: SVGUseElement | null;
  readonly metaTierUse: SVGUseElement | null;
  readonly roleBadge: HTMLSpanElement;
  readonly roleIconUse: SVGUseElement | null;
  readonly roleFull: HTMLSpanElement;
  readonly roleShort: HTMLSpanElement;
  readonly agent: HTMLSpanElement;
  readonly status: HTMLSpanElement;
  readonly file: HTMLSpanElement;
  readonly bar: HTMLSpanElement;
  latest: LaneTile;
}

let orgListSeq = 0;

function tileFace(
  tile: LaneTile,
  clickableSeat: boolean,
  onTap: (tile: LaneTile, face: HTMLElement) => void,
  getLatest: () => LaneTile,
): HTMLElement {
  if (tile.kind === "lane" && !clickableSeat) return el("div", "lane-face");
  const isButton = tile.kind !== "lane";
  const size = tile.kind === "idle" ? " tactile-sm" : "";
  const cls = isButton ? `tactile-btn${size} lane-face lane-btn` : "lane-face lane-btn";
  const face = button(cls);
  if (clickableSeat && tile.kind !== "conflict") face.setAttribute("aria-haspopup", "dialog");
  face.addEventListener("click", () => {
    onTap(getLatest(), face);
  });
  return face;
}

function buildRoleBadge(tile: LaneTile): {
  readonly roleBadge: HTMLSpanElement;
  readonly roleIconUse: SVGUseElement | null;
  readonly roleFull: HTMLSpanElement;
  readonly roleShort: HTMLSpanElement;
} {
  const roleBadge = el("span", "lane-role");
  const roleGlyph = icon(tile.roleIconId ?? "terminal");
  const roleIconUse = roleGlyph.querySelector("use");
  const roleFull = el("span", "lane-role-full");
  const roleShort = el("span", "lane-role-short");
  roleShort.setAttribute("aria-hidden", "true");
  roleBadge.append(roleGlyph, roleFull, roleShort);
  return { roleBadge, roleIconUse, roleFull, roleShort };
}

function buildTileMeta(tile: LaneTile) {
  const meta = el("span", "lane-meta");
  const tierGlyph = icon(tile.iconId, "lane-tier");
  const metaTierUse = tierGlyph.querySelector("use");
  const roleParts = buildRoleBadge(tile);
  const file = el("span", "lane-file");
  meta.append(tierGlyph, roleParts.roleBadge, file);
  return { meta, metaTierUse, ...roleParts, file };
}

function buildTile(
  tile: LaneTile,
  clickableSeat: boolean,
  onTap: (tile: LaneTile, face: HTMLElement) => void,
): TileNode {
  const item = el("li", "lane-tile");
  item.dataset["kind"] = tile.kind;
  let current = tile;
  const face = tileFace(tile, clickableSeat, onTap, () => current);
  const head = el("span", "lane-head");
  const glyph = icon(tile.iconId, "icon-xs lane-dot");
  const headIconUse = glyph.querySelector("use");
  const agent = el("span", "lane-agent");
  const status = el("span", "lane-status");
  head.append(glyph, agent, status);
  const { meta, ...metaParts } = buildTileMeta(tile);
  const bar = el("span", "lane-bar");
  bar.setAttribute("aria-hidden", "true");
  bar.append(el("i", "lane-fill"));
  face.append(head, meta, bar);
  item.append(face);
  return {
    item,
    kind: tile.kind,
    clickableSeat,
    face,
    headIconUse,
    ...metaParts,
    agent,
    status,
    bar,
    get latest() {
      return current;
    },
    set latest(next: LaneTile) {
      current = next;
    },
  };
}

function renderTile(node: TileNode, tile: LaneTile): void {
  node.latest = tile;
  writeAttr(node.item, "data-tone", tile.tone);
  const tierHref = `#i-${tile.iconId}`;
  if (node.headIconUse) writeAttr(node.headIconUse, "href", tierHref);
  if (node.metaTierUse) writeAttr(node.metaTierUse, "href", tierHref);
  const hasRole = tile.seatRole !== null && tile.roleIconId !== null;
  writeHidden(node.roleBadge, !hasRole);
  if (tile.seatRole !== null && tile.roleIconId !== null) {
    writeAttr(node.roleBadge, "data-role", tile.seatRole);
    if (node.roleIconUse) writeAttr(node.roleIconUse, "href", `#i-${tile.roleIconId}`);
    writeText(node.roleFull, tile.roleFull);
    writeText(node.roleShort, tile.roleShort);
  }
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
  private readonly list = el("ol", "org-tiles");
  private readonly controls: OrgControls;
  private readonly escalation: EscalationCard;
  private readonly tiles = new Map<string, TileNode>();

  constructor(
    private readonly ctx: RenderContext,
    private readonly options: OrgMapOptions,
  ) {
    orgListSeq += 1;
    const listId = `org-tiles-${String(orgListSeq)}`;
    this.list.id = listId;
    this.list.setAttribute("aria-label", "Swarm lanes");
    this.controls = new OrgControls(ctx.dispatch, {
      tilesListEl: this.list,
      tilesListId: listId,
      ...(options.onOpenPlaybooks ? { onOpenPlaybooks: options.onOpenPlaybooks } : {}),
      ...(options.onOpenOkr ? { onOpenOkr: options.onOpenOkr } : {}),
    });
    this.escalation = new EscalationCard(ctx.dispatch, this.element);
    this.list.append(this.escalation.element);

    const head = el("div", "org-head");
    head.append(this.spark.element, this.controls.element);
    this.element.setAttribute("aria-label", "Swarm org map");
    this.element.setAttribute("role", "region");
    this.element.append(head, this.list);
  }

  update(state: GameState): void {
    const isOrg = eraFor(state) === "org";
    this.escalation.update(state, isOrg);
    if (!isOrg) {
      this.spark.reset();
      return;
    }
    this.spark.update(state);
    this.controls.update(state);
    this.sync(buildLaneTiles(state));
  }

  destroy(): void {
    this.escalation.destroy();
    this.controls.destroy();
    this.tiles.clear();
    this.element.remove();
  }

  /** Keeps escalation card first, then one node per lane in order; rebuilds only on kind change. */
  private sync(tiles: readonly LaneTile[]): void {
    const keep = new Set(tiles.map((tile) => tile.key));
    for (const [key, node] of this.tiles) {
      if (keep.has(key)) continue;
      node.item.remove();
      this.tiles.delete(key);
    }
    if (this.list.firstElementChild !== this.escalation.element) {
      this.list.prepend(this.escalation.element);
    }
    const canOpenSeat = this.options.onOpenSeat !== undefined;
    tiles.forEach((tile, index) => {
      const clickableSeat = canOpenSeat && tile.seatId !== null;
      let node = this.tiles.get(tile.key);
      if (node?.kind !== tile.kind || node.clickableSeat !== clickableSeat) {
        const fresh = buildTile(tile, clickableSeat, this.onTap);
        if (node) node.item.replaceWith(fresh.item);
        node = fresh;
        this.tiles.set(tile.key, fresh);
      }
      const slot = index + 1;
      if (this.list.children[slot] !== node.item) {
        this.list.insertBefore(node.item, this.list.children[slot] ?? null);
      }
      renderTile(node, tile);
    });
  }

  private readonly onTap = (tile: LaneTile, face: HTMLElement): void => {
    if (tile.kind === "conflict") {
      this.options.onOpenConflict();
      return;
    }
    if (tile.seatId !== null && this.options.onOpenSeat !== undefined) {
      this.options.onOpenSeat(tile.seatId, face);
      return;
    }
    if (tile.kind === "idle") this.ctx.dispatch({ type: "Prompt", laneIndex: tile.laneIndex });
  };
}
