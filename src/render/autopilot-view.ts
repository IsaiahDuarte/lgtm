/**
 * Late-Act-2 "60s Autopilot" playfield view (spec §3.2.4): the Ops Strip's last control cell. While
 * offered it is the neutral `✈ Autopilot` key (`StartAutopilot`); while running it is the live pill
 * `✈ AUTOPILOT 0:42` with a draining bar and `7 PRs · +$412K` counters that tick up. It also stamps
 * `.app[data-mode-v6="autopilot"]` for the editor ring. The dock primary handles take-back.
 */
import { selectAutopilotView } from "../core/selectors/v6-selectors";
import type { AutopilotView as AutopilotSnapshot } from "../core/selectors/v6-selectors";
import type { GameState } from "../core/state";
import { button, el, icon, writeAttr, writeHidden, writeStyle, writeText } from "./dom";
import { CountUp, clockText } from "./count-up";
import { compactDollars } from "./objective-model";
import type { Dispatch } from "./view";

const COUNT_MS = 600;

/** `7 PRs · +$412K earned` (singular for one) so run earnings are clearly distinguished from wallet cash. */
export function autopilotCounterText(tickets: number, dollars: number): string {
  const prs = `${String(tickets)} PR${tickets === 1 ? "" : "s"}`;
  return `${prs} · +${compactDollars(dollars)} earned`;
}

export class AutopilotView {
  readonly element = el("div", "ops-cell ops-autopilot");
  private readonly offer = button("tactile-btn tactile-sm ops-ap-key hit");
  private readonly pill = el("div", "ap-pill");
  private readonly clock = el("span", "ap-clock num");
  private readonly counters = el("span", "ap-counters num");
  private readonly prs = el("span", "ap-prs");
  private readonly earned = el("span", "ap-earned");
  private readonly tickets = new CountUp(COUNT_MS);
  private readonly dollars = new CountUp(COUNT_MS);

  constructor(
    private readonly dispatch: Dispatch,
    private readonly app: HTMLElement,
    private readonly reducedMotion: () => boolean,
  ) {
    this.offer.append(icon("autopilot", "icon-xs"), el("span", "", "Autopilot"));
    this.offer.setAttribute("aria-label", "Autopilot: let agents merge without you for 60 seconds");
    this.offer.addEventListener("click", () => {
      this.dispatch({ type: "StartAutopilot" });
    });
    const head = el("span", "ap-head");
    head.append(icon("autopilot", "icon-xs"), el("span", "ap-word", "AUTOPILOT"), this.clock);
    const bar = el("span", "ap-bar");
    bar.setAttribute("aria-hidden", "true");
    this.counters.append(this.prs, this.earned);
    this.pill.setAttribute("role", "status");
    this.pill.append(head, this.counters, bar);
    this.element.dataset["pri"] = "1";
    this.element.append(this.offer, this.pill);
    this.element.hidden = true;
    this.offer.hidden = true;
    this.pill.hidden = true;
  }

  /** `isStripVisible`: the Ops Strip is showing (Era 2+); the `.app` mode stamp is written anyway. */
  update(state: GameState, isStripVisible: boolean): void {
    const view = selectAutopilotView(state);
    writeAttr(this.app, "data-mode-v6", view.isRunning ? "autopilot" : null);
    const isOffer = view.canStart && !view.isRunning;
    writeHidden(this.element, !isStripVisible || (!isOffer && !view.isRunning));
    writeHidden(this.offer, !isOffer);
    writeHidden(this.pill, !view.isRunning);
    if (view.isRunning) this.renderRunning(view);
  }

  destroy(): void {
    writeAttr(this.app, "data-mode-v6", null);
    this.element.remove();
  }

  private renderRunning(view: AutopilotSnapshot): void {
    const now = performance.now();
    const reduced = this.reducedMotion();
    const tickets = Math.round(this.tickets.next(view.ticketsShipped, now, reduced));
    const dollars = this.dollars.next(view.dollarsEarned, now, reduced);
    writeText(this.clock, clockText(view.remainingSec));
    writeText(this.prs, `${String(tickets)} PR${tickets === 1 ? "" : "s"}`);
    writeText(this.earned, ` · +${compactDollars(dollars)} earned`);
    writeStyle(this.pill, "--ap-ratio", view.ratio.toFixed(3));
    const label = `Autopilot running, ${clockText(view.remainingSec)} left, ${autopilotCounterText(view.ticketsShipped, view.dollarsEarned)}`;
    writeAttr(this.pill, "aria-label", label);
  }
}
