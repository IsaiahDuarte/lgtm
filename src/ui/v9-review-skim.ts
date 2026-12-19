/**
 * Review Queue `Skim all` keyboard & click fallback enhancer (Spec §3):
 * mounts `.skim-all` inside `dialog.review-queue > .drawer-head` and an inline accuracy readout
 * (`~XX% accurate`) inside `.drawer-foot` once `skim_accuracy` is unlocked. Touches zero DOM at
 * Act 1 t=0 before unlock and stays idempotent if `.skim-all` already exists.
 */
import { selectAct1AutomationView } from "../core/selectors/v9-selectors";
import type { Act1AutomationView } from "../core/selectors/v9-selectors";
import type { GameState } from "../core/state";
import { button, el, icon, writeAttr, writeDisabled, writeHidden, writeText } from "./dom";
import type { UiContext, UiView } from "./view";

interface SkimMountNodes {
  readonly btn: HTMLButtonElement;
  readonly count: HTMLSpanElement;
  readonly acc: HTMLSpanElement;
}

function defaultFindDialog(): HTMLDialogElement | null {
  return document.querySelector<HTMLDialogElement>("dialog.review-queue");
}

function mountSkimNodes(dialog: HTMLDialogElement, onSkim: () => void): SkimMountNodes | null {
  const head = dialog.querySelector<HTMLElement>(".drawer-head");
  const foot = dialog.querySelector<HTMLElement>(".drawer-foot");
  if (!head || !foot || head.querySelector(".skim-all") !== null) return null;

  const btn = button("btn btn-sm skim-all");
  const count = el("span", "num", "0");
  btn.append(icon("upg-skim"), document.createTextNode("Skim all "), count);
  btn.hidden = true;
  btn.addEventListener("click", onSkim);

  const closeBtn = head.querySelector<HTMLElement>(".icon-btn");
  if (closeBtn) head.insertBefore(btn, closeBtn);
  else head.append(btn);

  const acc = el("span", "skim-acc");
  acc.hidden = true;
  foot.append(acc);
  return { btn, count, acc };
}

function syncMountedSkim(mounted: SkimMountNodes, auto: Act1AutomationView): void {
  const show = auto.batchSkimUnlocked;
  writeHidden(mounted.btn, !show);
  writeDisabled(mounted.btn, !auto.canBatchSkim);
  writeText(mounted.count, String(auto.pendingBoilerplateCount));
  writeAttr(
    mounted.btn,
    "aria-label",
    `Skim all ${String(auto.pendingBoilerplateCount)} boilerplate hunks (~${String(auto.skimAccuracyPct)}% accurate)`,
  );
  writeHidden(mounted.acc, !show);
  writeText(mounted.acc, ` · ~${String(auto.skimAccuracyPct)}% accurate`);
}

/** Creates the Review Queue `Skim all` fallback view controller. */
export function createReviewQueueSkimView(
  ctx: UiContext,
  findDialog: () => HTMLDialogElement | null = defaultFindDialog,
): UiView {
  const anchor = el("span");
  anchor.hidden = true;
  let mounted: SkimMountNodes | null = null;
  let mountedDialog: HTMLDialogElement | null = null;
  const onSkim = (): void => {
    ctx.dispatch({ type: "BatchSkimBoilerplate" });
  };
  return {
    element: anchor,
    update(state: GameState) {
      const auto = selectAct1AutomationView(state);
      if (!auto.batchSkimUnlocked && mounted === null) return;
      const dialog = findDialog();
      if (dialog !== null && (mounted === null || mountedDialog !== dialog)) {
        mounted?.btn.remove();
        mounted?.acc.remove();
        mounted = mountSkimNodes(dialog, onSkim);
        mountedDialog = mounted !== null ? dialog : null;
      }
      if (mounted !== null) syncMountedSkim(mounted, auto);
    },
    destroy() {
      mounted?.btn.remove();
      mounted?.acc.remove();
      mounted = null;
      mountedDialog = null;
      anchor.remove();
    },
  };
}
