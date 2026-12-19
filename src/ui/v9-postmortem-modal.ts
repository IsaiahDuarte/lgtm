/**
 * Postmortem 1-of-3 Draft Modal (`dialog.modal.pm-modal`, Spec §11).
 * Opens automatically when `state.v9.endless.postmortemDraft` is active (two-step pick: select one
 * of 3 `.pm-card` radios, then click `Adopt draft` in `.modal-foot` dispatching `PickPostmortemPerk`).
 * `Escape` is disabled via `cancel` `preventDefault`; `Decide later` `.btn-ghost` defers cleanly.
 */
import { getPostmortemDraftPerk } from "../core/content/v9/endless-okrs";
import type {
  PostmortemDraftPerkDef,
  PostmortemPerkCategory,
} from "../core/content/v9/endless-okrs";
import { selectEndlessOrgView } from "../core/selectors/v9-selectors";
import type { GameState, PostmortemDraftState } from "../core/state";
import { button, el, icon, writeAttr, writeDisabled } from "./dom";
import { nextTabIndex } from "./tablist";
import type { UiContext, UiView } from "./view";

export interface PostmortemModalOptions {
  readonly isBlocked: () => boolean;
}

export interface PostmortemModalView extends UiView {
  openCurrent(opener?: HTMLElement | null): boolean;
  close(): void;
}

const CAT_META: Readonly<
  Record<
    PostmortemPerkCategory,
    { readonly attr: "process" | "tooling" | "culture"; readonly label: string }
  >
> = {
  playbook_mod: { attr: "process", label: "Process" },
  lint_rule: { attr: "tooling", label: "Tooling" },
  seat_perk: { attr: "culture", label: "Culture" },
};

interface ModalDom {
  readonly dialog: HTMLDialogElement;
  readonly cardsWrap: HTMLDivElement;
  readonly adoptBtn: HTMLButtonElement;
  readonly laterBtn: HTMLButtonElement;
}

function buildModalDom(onLater: () => void, onAdopt: () => void): ModalDom {
  const dialog = el("dialog", "modal pm-modal");
  dialog.setAttribute("aria-labelledby", "pm-modal-title");
  const head = el("header", "modal-head");
  const title = el("h2", "modal-title", "Postmortem draft");
  title.id = "pm-modal-title";
  const laterBtn = button("btn btn-sm btn-ghost pm-later", "Decide later");
  laterBtn.addEventListener("click", onLater);
  head.append(icon("upg-postmortem", "icon-sm"), title, laterBtn);

  const cardsWrap = el("div", "pm-cards");
  cardsWrap.setAttribute("role", "radiogroup");
  cardsWrap.setAttribute("aria-label", "Postmortem drafts");
  const body = el("div", "modal-body");
  body.append(cardsWrap);

  const foot = el("footer", "modal-foot");
  const adoptBtn = button("tactile-btn tactile-approve", "Adopt draft");
  adoptBtn.disabled = true;
  adoptBtn.addEventListener("click", onAdopt);
  foot.append(adoptBtn);

  dialog.append(head, body, foot);
  return { dialog, cardsWrap, adoptBtn, laterBtn };
}

function buildPerkCard(
  perk: PostmortemDraftPerkDef,
  index: number,
  onSelect: (perkId: string) => void,
): HTMLButtonElement {
  const card = button("pm-card");
  card.setAttribute("role", "radio");
  card.setAttribute("aria-checked", "false");
  card.tabIndex = index === 0 ? 0 : -1;
  card.dataset["perkId"] = perk.id;
  const catMeta = CAT_META[perk.category];
  const cat = el("span", "pm-cat", catMeta.label);
  cat.dataset["cat"] = catMeta.attr;
  card.append(cat, el("span", "pm-title", perk.title), el("span", "pm-effect", perk.summary));
  card.addEventListener("click", () => {
    onSelect(perk.id);
  });
  return card;
}

/** Maps a core Postmortem perk category to Opus's spec pill attribute & display label. */
export function postmortemCategoryMeta(category: PostmortemPerkCategory): {
  readonly attr: "process" | "tooling" | "culture";
  readonly label: string;
} {
  return CAT_META[category];
}

/** Resolves valid perk definitions for a 1-of-3 Postmortem draft in option order. */
export function resolveDraftPerks(draft: PostmortemDraftState): readonly PostmortemDraftPerkDef[] {
  const perks: PostmortemDraftPerkDef[] = [];
  for (const perkId of draft.options) {
    const def = getPostmortemDraftPerk(perkId);
    if (def !== undefined) perks.push(def);
  }
  return perks;
}

class PostmortemModalController implements PostmortemModalView {
  readonly element: HTMLDialogElement;
  private readonly dom: ModalDom;
  private activeDraft: PostmortemDraftState | null = null;
  private renderedDraftId: string | null = null;
  private deferredDraftId: string | null = null;
  private selectedPerkId: string | null = null;
  private cardBtns: HTMLButtonElement[] = [];
  private opener: HTMLElement | null = null;

  constructor(
    private readonly ctx: UiContext,
    private readonly options: PostmortemModalOptions,
  ) {
    this.dom = buildModalDom(
      () => {
        this.deferAndClose();
      },
      () => {
        this.adoptSelected();
      },
    );
    this.element = this.dom.dialog;
    this.element.addEventListener("cancel", this.onCancel);
    this.element.addEventListener("close", this.onCloseEvent);
    this.dom.cardsWrap.addEventListener("keydown", this.onCardsKeyDown);
  }

  openCurrent(opener?: HTMLElement | null): boolean {
    if (this.activeDraft === null) return false;
    this.deferredDraftId = null;
    this.showDraft(this.activeDraft, opener);
    return true;
  }

  close(): void {
    if (this.element.open) this.element.close();
  }

  update(state: GameState): void {
    const draft = selectEndlessOrgView(state).postmortemDraft;
    this.activeDraft = draft;
    if (draft === null) {
      this.deferredDraftId = null;
      this.renderedDraftId = null;
      this.selectedPerkId = null;
      this.close();
      return;
    }
    if (this.element.open) {
      if (draft.id !== this.renderedDraftId) this.populateDraft(draft);
      return;
    }
    if (draft.id === this.deferredDraftId) return;
    if (this.options.isBlocked() || document.querySelector("dialog[open]") !== null) return;
    this.showDraft(draft);
  }

  destroy(): void {
    this.element.removeEventListener("cancel", this.onCancel);
    this.element.removeEventListener("close", this.onCloseEvent);
    this.dom.cardsWrap.removeEventListener("keydown", this.onCardsKeyDown);
    this.close();
    this.element.remove();
  }

  private showDraft(draft: PostmortemDraftState, opener?: HTMLElement | null): void {
    this.populateDraft(draft);
    const fallback = document.activeElement;
    this.opener = opener ?? (fallback instanceof HTMLElement ? fallback : null);
    if (!this.element.isConnected) document.body.append(this.element);
    if (!this.element.open) this.element.showModal();
    (this.cardBtns[0] ?? this.dom.laterBtn).focus();
  }

  private populateDraft(draft: PostmortemDraftState): void {
    this.renderedDraftId = draft.id;
    this.selectedPerkId = null;
    writeDisabled(this.dom.adoptBtn, true);
    const perks = resolveDraftPerks(draft);
    this.cardBtns = perks.map((perk, idx) =>
      buildPerkCard(perk, idx, (perkId) => {
        this.selectPerk(perkId, false);
      }),
    );
    this.dom.cardsWrap.replaceChildren(...this.cardBtns);
  }

  private selectPerk(perkId: string, focus: boolean): void {
    this.selectedPerkId = perkId;
    writeDisabled(this.dom.adoptBtn, false);
    for (const btn of this.cardBtns) {
      const checked = btn.dataset["perkId"] === perkId;
      writeAttr(btn, "aria-checked", checked ? "true" : "false");
      writeAttr(btn, "tabindex", checked ? "0" : "-1");
      if (checked && focus) btn.focus();
    }
  }

  private deferAndClose(): void {
    if (this.activeDraft !== null) this.deferredDraftId = this.activeDraft.id;
    this.close();
  }

  private adoptSelected(): void {
    if (this.selectedPerkId === null) return;
    const perkId = this.selectedPerkId;
    this.selectedPerkId = null;
    this.ctx.dispatch({ type: "PickPostmortemPerk", perkId });
    this.close();
  }

  private readonly onCardsKeyDown = (event: KeyboardEvent): void => {
    if (this.cardBtns.length === 0) return;
    const activeEl = document.activeElement;
    const focusedIdx = this.cardBtns.findIndex((b) => b === activeEl);
    const selectedIdx = this.cardBtns.findIndex((b) => b.dataset["perkId"] === this.selectedPerkId);
    const idx = focusedIdx >= 0 ? focusedIdx : Math.max(0, selectedIdx);
    const orientation =
      event.key === "ArrowUp" || event.key === "ArrowDown" ? "vertical" : "horizontal";
    const next = nextTabIndex(idx, this.cardBtns.length, event.key, orientation);
    const target = next === null ? undefined : this.cardBtns[next];
    const perkId = target?.dataset["perkId"];
    if (!perkId) return;
    event.preventDefault();
    this.selectPerk(perkId, true);
  };

  private readonly onCancel = (event: Event): void => {
    event.preventDefault();
  };

  private readonly onCloseEvent = (): void => {
    if (this.opener?.isConnected) this.opener.focus();
    this.opener = null;
  };
}

/** Creates the V9 Postmortem 1-of-3 Draft Modal (`dialog.modal.pm-modal`). */
export function createPostmortemModal(
  ctx: UiContext,
  options: PostmortemModalOptions,
): PostmortemModalView {
  return new PostmortemModalController(ctx, options);
}
