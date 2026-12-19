/**
 * V9 §7 Era 3 Escalation Card (`li.esc-card`, first child of `.org-tiles`, spanning all columns).
 * Shows one active Escalation Queue item with agent confidence bar, evidence summary, `+N` badge
 * for additional queued escalations, and 3-key tactile row (`Approve` / `Block` / `Send back`,
 * keys `1` / `2` / `3`). Moves focus to Approve on mount only if focus was already in `.org-map`.
 */
import { tierName } from "../core/content/brand";
import { selectAgentOrgView } from "../core/selectors/v9-selectors";
import type { EscalationDecision, EscalationItem, GameState } from "../core/state";
import {
  button,
  el,
  icon,
  shouldIgnoreShortcut,
  writeAttr,
  writeHidden,
  writeStyle,
  writeText,
} from "./dom";
import { splitFilePath } from "./hunk-meta";
import type { Dispatch } from "./view";

export type EscalationSeverity = "risky" | "logic";

export interface EscalationCardModel {
  readonly id: string;
  readonly severity: EscalationSeverity;
  readonly leadText: string;
  readonly summaryText: string;
  readonly fileName: string;
  readonly confidence01: string;
  readonly moreCountText: string;
  readonly ariaLabel: string;
}

const SHORTCUT_DECISIONS: Readonly<Record<string, EscalationDecision>> = {
  "1": "approve",
  "2": "block",
  "3": "send_back",
};

function severityFor(item: EscalationItem): EscalationSeverity {
  if (
    item.reason === "critical_incident" ||
    item.reason === "gatekeeper_risky" ||
    item.suspectedBugType !== null
  ) {
    return "risky";
  }
  return "logic";
}

/** Pure projection of the head Escalation Queue item for DOM rendering and Vitest unit tests. */
export function buildEscalationCardModel(
  escalations: readonly EscalationItem[],
): EscalationCardModel | null {
  const head = escalations[0];
  if (head === undefined) return null;
  const pct = Math.min(100, Math.max(0, Math.round(head.confidencePct)));
  const agent = tierName(head.agentTier);
  const fileName = splitFilePath(head.filePath).name;
  const leadText = `${agent} ${String(pct)}%`;
  const extra = escalations.length - 1;
  const moreCountText = extra > 0 ? `+${String(extra)}` : "";
  const filePart = fileName === "" ? "" : ` in ${fileName}`;
  return {
    id: head.id,
    severity: severityFor(head),
    leadText,
    summaryText: head.summary,
    fileName,
    confidence01: (pct / 100).toFixed(2),
    moreCountText,
    ariaLabel: `${leadText} sure: ${head.summary}${filePart}`,
  };
}

let escSeq = 0;

export class EscalationCard {
  readonly element: HTMLLIElement;
  private readonly lead: HTMLElement;
  private readonly summary: HTMLSpanElement;
  private readonly fileWrap: HTMLSpanElement;
  private readonly fileCode: HTMLElement;
  private readonly more: HTMLSpanElement;
  private readonly conf: HTMLSpanElement;
  private readonly approveBtn: HTMLButtonElement;
  private currentId: string | null = null;
  private activeInOrg = false;

  constructor(
    private readonly dispatch: Dispatch,
    private readonly orgMapEl: HTMLElement,
  ) {
    escSeq += 1;
    const titleId = `esc-t-${String(escSeq)}`;
    this.element = el("li", "esc-card");
    this.element.setAttribute("role", "group");
    this.element.setAttribute("aria-labelledby", titleId);
    this.element.hidden = true;

    const head = el("div", "esc-head");
    const text = el("p", "esc-text");
    text.id = titleId;
    this.lead = el("b", "num");
    this.summary = el("span");
    this.fileCode = el("code");
    this.fileWrap = el("span");
    this.fileWrap.append(document.createTextNode(" in "), this.fileCode);
    text.append(this.lead, document.createTextNode(" sure: "), this.summary, this.fileWrap);

    this.more = el("span", "esc-more num");
    this.more.hidden = true;
    head.append(icon("alert"), text, this.more);

    this.conf = el("span", "esc-conf");
    this.conf.setAttribute("aria-hidden", "true");

    const acts = el("div", "esc-acts");
    this.approveBtn = this.makeAction("tactile-approve", "Approve", "1", "approve");
    const blockBtn = this.makeAction("tactile-danger", "Block", "2", "block");
    const backBtn = this.makeAction("", "Send back", "3", "send_back");
    acts.append(this.approveBtn, blockBtn, backBtn);

    this.element.append(head, this.conf, acts);
    document.addEventListener("keydown", this.onKeyDown);
  }

  update(state: GameState, isOrgEra: boolean): void {
    this.activeInOrg = isOrgEra;
    const model = isOrgEra ? buildEscalationCardModel(selectAgentOrgView(state).escalations) : null;
    if (model === null) {
      this.currentId = null;
      writeHidden(this.element, true);
      return;
    }
    const mountedFresh = this.currentId === null;
    const focusInsideOrg = mountedFresh && this.orgMapEl.contains(document.activeElement);
    this.currentId = model.id;
    writeHidden(this.element, false);
    writeAttr(this.element, "data-sev", model.severity);
    writeText(this.lead, model.leadText);
    writeText(this.summary, model.summaryText);
    const hideFile = model.fileName === "" || model.summaryText.includes(model.fileName);
    writeHidden(this.fileWrap, hideFile);
    writeText(this.fileCode, model.fileName);
    writeHidden(this.more, model.moreCountText === "");
    writeText(this.more, model.moreCountText);
    writeStyle(this.conf, "--p", model.confidence01);
    if (focusInsideOrg) this.approveBtn.focus();
  }

  destroy(): void {
    document.removeEventListener("keydown", this.onKeyDown);
    this.element.remove();
  }

  private makeAction(
    toneClass: string,
    label: string,
    shortcut: string,
    decision: EscalationDecision,
  ): HTMLButtonElement {
    const cls = toneClass ? `tactile-btn tactile-sm ${toneClass}` : "tactile-btn tactile-sm";
    const btn = button(cls, label);
    btn.setAttribute("aria-keyshortcuts", shortcut);
    btn.addEventListener("click", () => {
      this.resolve(decision);
    });
    return btn;
  }

  private resolve(decision: EscalationDecision): void {
    if (this.currentId === null) return;
    this.dispatch({ type: "ResolveEscalation", escalationId: this.currentId, decision });
  }

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (!this.activeInOrg || this.currentId === null || this.element.hidden) return;
    if (event.defaultPrevented || shouldIgnoreShortcut(event)) return;
    if (this.orgMapEl.closest("[inert]") !== null) return;
    const decision = SHORTCUT_DECISIONS[event.key];
    if (decision === undefined) return;
    event.preventDefault();
    this.resolve(decision);
  };
}
