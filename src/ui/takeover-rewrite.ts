/**
 * The Rewrite takeover pane (spec §2.5): a 3×4 (phone) / 4×3 (desktop) grid of legacy files to
 * smash in 30 s. Each `button.rw-block` shows its file name and hit pips; a hit plays a 120 ms crack
 * (CSS, keyed on `data-hits` so every hit restarts it), and a smashed block flips to a flat
 * `--ok-bg` chip with the clean Rust module that replaced it. The dock's `Smash next` (Space) hits
 * the lowest-index block. The grid is built once per rewrite; frames only do guarded writes.
 */
import { REWRITE_RUST_MODULES } from "../core/content/v6/v6-copy";
import type { GameState, RewriteBlock } from "../core/state";
import { button, el, icon, writeAttr, writeDisabled, writeText } from "./dom";
import type { TakeoverPane } from "./takeover-types";
import type { UiContext } from "./view";

/** Most hits a legacy block can take (core rolls 1–3). */
export const REWRITE_MAX_HITS = 3;

/** Clean Rust module revealed under a smashed block. */
export function rustModuleFor(index: number): string {
  return REWRITE_RUST_MODULES[index % REWRITE_RUST_MODULES.length] ?? "main.rs";
}

/** `Smashed 5/8 · Rust modules: 5`. */
export function rewriteProgressText(smashed: number, target: number): string {
  return `Smashed ${String(smashed)}/${String(target)} · Rust modules: ${String(smashed)}`;
}

function resolvedRustLabel(block: RewriteBlock): string {
  return block.rustLabel !== "" ? block.rustLabel : rustModuleFor(block.index);
}

/** Spoken label for one block. */
export function rewriteBlockLabel(block: RewriteBlock): string {
  if (block.hitsLeft <= 0) return `${block.label}, rewritten as ${resolvedRustLabel(block)}`;
  const hits = block.hitsLeft === 1 ? "1 hit" : `${String(block.hitsLeft)} hits`;
  return `Smash ${block.label}, ${hits} left`;
}

interface BlockNodes {
  readonly button: HTMLButtonElement;
  readonly pips: readonly HTMLElement[];
}

function appendBreakableFilename(target: HTMLElement, label: string): void {
  const parts = label.split(/([_.])/);
  for (const part of parts) {
    if (part === "") continue;
    target.append(document.createTextNode(part));
    if (part === "_" || part === ".") target.append(document.createElement("wbr"));
  }
}

function buildBlock(block: RewriteBlock, onSmash: (index: number) => void): BlockNodes {
  const node = button("tactile-btn tactile-sm rw-block");
  node.dataset["index"] = String(block.index);
  const file = el("span", "rw-file mono");
  appendBreakableFilename(file, block.label);
  const pipRow = el("span", "rw-pips");
  pipRow.setAttribute("aria-hidden", "true");
  const pips = Array.from({ length: REWRITE_MAX_HITS }, () => el("i", "rw-pip"));
  pipRow.append(...pips);
  const rust = el("span", "rw-rust mono");
  rust.append(icon("check", "icon-xs"), document.createTextNode(resolvedRustLabel(block)));
  node.append(file, pipRow, rust);
  node.addEventListener("click", () => {
    onSmash(block.index);
  });
  return { button: node, pips };
}

function renderBlock(nodes: BlockNodes, block: RewriteBlock): void {
  const isSmashed = block.hitsLeft <= 0;
  const isDamaged = block.hitsLeft < block.maxHits;
  writeAttr(nodes.button, "data-hits", String(Math.max(0, block.hitsLeft)));
  writeAttr(nodes.button, "data-damaged", isDamaged ? "true" : null);
  writeAttr(nodes.button, "data-smashed", isSmashed ? "true" : null);
  writeDisabled(nodes.button, isSmashed);
  writeAttr(nodes.button, "aria-label", rewriteBlockLabel(block));
  nodes.pips.forEach((pip, index) => {
    writeAttr(pip, "data-on", index < block.hitsLeft ? "true" : null);
  });
}

/** Creates the Rewrite pane; blocks dispatch `SmashRewriteBlock` directly. */
export function createRewritePane(ctx: UiContext): TakeoverPane {
  const element = el("section", "tk-pane tk-rewrite");
  const lede = el("p", "tk-lede", "Smash the legacy files before the timer runs out.");
  const grid = el("ul", "rw-grid");
  grid.setAttribute("aria-label", "Legacy files");
  const progress = el("p", "tk-progress rw-progress");
  element.append(lede, grid, progress);
  let blocks: readonly BlockNodes[] = [];
  let builtKey = "";
  const smash = (blockIndex: number): void => {
    ctx.dispatch({ type: "SmashRewriteBlock", blockIndex });
  };
  return {
    element,
    update(state: GameState) {
      const rewrite = state.v6.rewrite;
      if (rewrite === null) return;
      const key = rewrite.blocks.map((block) => block.label).join("|");
      if (key !== builtKey) {
        builtKey = key;
        blocks = rewrite.blocks.map((block) => buildBlock(block, smash));
        grid.replaceChildren(...blocks.map((nodes) => wrapItem(nodes.button)));
      }
      rewrite.blocks.forEach((block, index) => {
        const nodes = blocks[index];
        if (nodes !== undefined) renderBlock(nodes, block);
      });
      writeText(progress, rewriteProgressText(rewrite.smashed, rewrite.target));
    },
  };
}

function wrapItem(node: HTMLElement): HTMLLIElement {
  const item = el("li", "rw-cell");
  item.append(node);
  return item;
}
