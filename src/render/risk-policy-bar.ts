/**
 * Era 3 Risk Policy bar (spec §3.3.2): a 3-segment radiogroup (`Careful` / `Balanced` / `YOLO`)
 * that dispatches `SetRiskPolicy`, the Act 3 "allocate" verb. The checked segment wears the indigo
 * selection treatment; arrow keys move the choice like a native radio group. Guarded writes only.
 */
import type { RiskPolicyOption, RiskPolicyView } from "../core/selectors/v6-selectors";
import { selectRiskPolicyView } from "../core/selectors/v6-selectors";
import type { GameState, RiskPolicy } from "../core/state";
import { button, el, writeAttr, writeHidden } from "./dom";
import type { Dispatch } from "./view";

interface Segment {
  readonly policy: RiskPolicy;
  readonly node: HTMLButtonElement;
}

/** The policy an arrow key moves to (wraps around), or null for any other key. */
export function arrowTarget(
  options: readonly RiskPolicyOption[],
  current: RiskPolicy,
  key: string,
): RiskPolicy | null {
  const step = key === "ArrowRight" || key === "ArrowDown" ? 1 : 0;
  const back = key === "ArrowLeft" || key === "ArrowUp" ? -1 : 0;
  const delta = step + back;
  if (delta === 0 || options.length === 0) return null;
  const index = options.findIndex((option) => option.policy === current);
  const next = (Math.max(0, index) + delta + options.length) % options.length;
  return options[next]?.policy ?? null;
}

function buildSegment(option: RiskPolicyOption, onPick: (policy: RiskPolicy) => void): Segment {
  const node = button("risk-seg");
  node.setAttribute("role", "radio");
  node.title = option.sub;
  node.append(el("span", "risk-seg-lbl", option.label), el("span", "risk-seg-sub", option.sub));
  node.addEventListener("click", () => {
    onPick(option.policy);
  });
  return { policy: option.policy, node };
}

export class RiskPolicyBar {
  readonly element = el("div", "risk-bar");
  private readonly group = el("div", "risk-group");
  private segments: readonly Segment[] = [];
  private view: RiskPolicyView | null = null;

  constructor(private readonly dispatch: Dispatch) {
    this.group.setAttribute("role", "radiogroup");
    this.group.setAttribute("aria-label", "Risk policy");
    this.group.addEventListener("keydown", this.onKeyDown);
    this.element.append(el("span", "risk-lbl", "Risk"), this.group);
    this.element.hidden = true;
  }

  update(state: GameState): void {
    const view = selectRiskPolicyView(state);
    this.view = view;
    writeHidden(this.element, !view.unlocked);
    if (!view.unlocked) return;
    if (this.segments.length === 0) this.mount(view.options);
    for (const segment of this.segments) {
      const isChecked = segment.policy === view.current;
      writeAttr(segment.node, "aria-checked", isChecked ? "true" : "false");
      writeAttr(segment.node, "tabindex", isChecked ? "0" : "-1");
    }
  }

  private mount(options: readonly RiskPolicyOption[]): void {
    this.segments = options.map((option) =>
      buildSegment(option, (policy) => {
        this.pick(policy);
      }),
    );
    this.group.append(...this.segments.map((segment) => segment.node));
  }

  private pick(policy: RiskPolicy): void {
    if (this.view?.current === policy) return;
    this.dispatch({ type: "SetRiskPolicy", policy });
  }

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (this.view === null) return;
    const target = arrowTarget(this.view.options, this.view.current, event.key);
    if (target === null) return;
    event.preventDefault();
    this.pick(target);
    this.segments.find((segment) => segment.policy === target)?.node.focus();
  };
}
