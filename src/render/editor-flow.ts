/** Pure Flow mug presentation (tab strip): fill, readiness, visible text and accessible label. */
import type { FlowState } from "../core/state";
import { toPercent } from "./hunk-meta";

const FILL_PRECISION = 1000;

/** Everything the Flow mug button renders for one FlowState. */
export interface FlowMugModel {
  /** `--fill` value 0..1 (meter, or remaining Flow State time while active). */
  readonly fill: string;
  readonly isReady: boolean;
  readonly isActive: boolean;
  readonly text: string;
  /** Seconds left shown inside the draining ring while active (`""` otherwise). */
  readonly ringText: string;
  readonly label: string;
}

function formatFill(ratio: number): string {
  const clamped = Math.max(0, Math.min(1, ratio));
  return String(Math.round(clamped * FILL_PRECISION) / FILL_PRECISION);
}

/** Derives the Flow mug's display from the Flow state. */
export function flowMugModel(flow: FlowState): FlowMugModel {
  const isActive = flow.activeRemainingSec > 0;
  if (isActive) {
    const seconds = Math.ceil(flow.activeRemainingSec);
    const remainingRatio = flow.durationSec > 0 ? flow.activeRemainingSec / flow.durationSec : 1;
    return {
      fill: formatFill(remainingRatio),
      isReady: false,
      isActive,
      text: `${String(seconds)}s`,
      ringText: String(seconds),
      label: `Flow State active, ${String(seconds)} seconds left.`,
    };
  }
  const percent = toPercent(flow.meter);
  return {
    fill: formatFill(flow.meter),
    isReady: flow.meter >= 1,
    isActive,
    text: `${String(percent)}%`,
    ringText: "",
    label: `Flow meter ${String(percent)}%. Tap when full for Flow State.`,
  };
}
