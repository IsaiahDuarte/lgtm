/**
 * One shared `<dialog>` for every Acts 2-3 moment (data-driven by `v1-model.ts`): the Swarm merge
 * conflict (ours vs theirs), Act bosses (one big focused action button, so Space / Enter press it), The PR
 * finale choice, the Sprout job-hop offer, and Trophies (reached ending + all 30 achievements).
 * Decisions cannot be dismissed with Esc; Trophies can. Nothing here shows until core state (or the
 * player, via the header's Trophies button) asks for it.
 */
import type { GameState } from "../core/state";
import { el, writeAttr } from "./dom";
import { BLOCKING_OVERLAYS, overlayModel, pickOverlay } from "./v1-model";
import type { OverlayKind } from "./v1-model";
import { buildParts, renderOverlay } from "./v1-overlay-parts";
import type { Parts } from "./v1-overlay-parts";
import type { Dispatch, UiContext, UiView } from "./view";

/** V1 overlay handle; the header's Trophies button calls `openTrophies`. */
export interface V1OverlayView extends UiView {
  openTrophies(opener: HTMLElement | null): void;
}

interface OverlayState {
  readonly dialog: HTMLDialogElement;
  readonly parts: Parts;
  readonly dispatch: Dispatch;
  kind: OverlayKind | null;
  requested: boolean;
  opener: HTMLElement | null;
  last: GameState | null;
}

function hide(overlay: OverlayState): void {
  overlay.kind = null;
  if (overlay.dialog.open) overlay.dialog.close();
  const opener = overlay.opener;
  overlay.opener = null;
  if (opener?.isConnected) opener.focus();
}

function sync(overlay: OverlayState, state: GameState): void {
  overlay.last = state;
  const { parts, dialog } = overlay;
  const next = pickOverlay(state, overlay.requested);
  if (next !== "trophies" && next !== null) overlay.requested = false;
  if (next === null) {
    if (overlay.kind !== null) hide(overlay);
    return;
  }
  const model = overlayModel(state, next);
  if (model === null) return;
  writeAttr(dialog, "data-kind", next);
  const rebuilt = renderOverlay(parts, next, model, state, overlay.dispatch);
  if (!dialog.open && dialog.isConnected) {
    const active = document.activeElement;
    if (overlay.opener === null && active instanceof HTMLElement) overlay.opener = active;
    dialog.showModal();
  }
  if (next === overlay.kind && !rebuilt) return;
  overlay.kind = next;
  const first = next === "trophies" ? parts.close : parts.choices.querySelector("button");
  first?.focus();
}

function closeTrophies(overlay: OverlayState): void {
  overlay.requested = false;
  if (overlay.kind === "trophies") hide(overlay);
}

function createOverlayState(ctx: UiContext): OverlayState {
  const dialog = el("dialog", "modal v1-modal");
  dialog.setAttribute("aria-labelledby", "v1-title");
  const close = (): void => {
    closeTrophies(overlay);
  };
  const { root, parts } = buildParts(close);
  dialog.append(...root);
  const overlay: OverlayState = {
    dialog,
    parts,
    dispatch: (command) => {
      ctx.dispatch(command);
      if (command.type === "EnterEndlessMode") close();
    },
    kind: null,
    requested: false,
    opener: null,
    last: null,
  };
  return overlay;
}

/** Creates the overlay; mount `element` anywhere (it opens in the top layer via showModal). */
export function createV1Overlay(ctx: UiContext): V1OverlayView {
  const overlay = createOverlayState(ctx);
  const { dialog } = overlay;
  const onCancel = (event: Event): void => {
    event.preventDefault();
    if (overlay.kind !== null && !BLOCKING_OVERLAYS.has(overlay.kind)) closeTrophies(overlay);
  };
  dialog.addEventListener("cancel", onCancel);
  return {
    element: dialog,
    update(state) {
      sync(overlay, state);
    },
    openTrophies(opener) {
      overlay.requested = true;
      overlay.opener = opener;
      if (overlay.last !== null) sync(overlay, overlay.last);
    },
    destroy() {
      dialog.removeEventListener("cancel", onCancel);
      if (dialog.open) dialog.close();
    },
  };
}
