/**
 * Pure Prompt Stance key model (spec §2.4): the phone key cycles Standard → Careful → ULTRATHINK →
 * YOLO; the wide dock shows the three non-standard cards (tapping the pressed one returns to
 * Standard). The key only shows in Prompt states, where the dock's secondary slot is empty.
 */
import type { PromptStanceDef } from "../core/content/v6/prompt-stances";
import type { StanceView } from "../core/selectors/v6-selectors";
import type { PromptStance } from "../core/state";
import type { DockFocus } from "./dock-types";

/** Primary-key states that leave the secondary slot empty for the stance key. */
const PROMPT_FOCUSES: ReadonlySet<DockFocus> = new Set(["prompt", "streaming", "limited"]);

/** Compact phone-key labels & effects sized to fit 390px cleanly without truncation. */
const PHONE_LABELS: Readonly<Record<PromptStance, string>> = {
  standard: "STANCE",
  careful: "Careful",
  ultra: "ULTRA",
  yolo: "YOLO",
};
const PHONE_EFFECTS: Readonly<Record<PromptStance, string>> = {
  standard: "tap to pick",
  careful: "-35% bugs",
  ultra: "+1 credit",
  yolo: "+35% cash",
};

export interface StanceCard {
  readonly stance: PromptStance;
  readonly label: string;
  readonly effect: string;
  readonly iconId: string;
  readonly isPressed: boolean;
}

export interface StanceKeyModel {
  readonly visible: boolean;
  readonly iconId: string;
  readonly shortLabel: string;
  readonly effect: string;
  /** Position of the current stance in the cycle (0..3) for the three dots (0 = none lit). */
  readonly position: number;
  readonly isReady: boolean;
  readonly ariaLabel: string;
  readonly next: PromptStance;
  readonly cards: readonly StanceCard[];
}

function defFor(view: StanceView, stance: PromptStance): PromptStanceDef | undefined {
  return view.options.find((option) => option.stance === stance);
}

/** The stance after `current` in cycle order. */
export function nextStance(view: StanceView): PromptStance {
  const index = view.options.findIndex((option) => option.stance === view.current);
  return view.options[(index + 1) % view.options.length]?.stance ?? "standard";
}

/** What tapping a wide-dock card does: pick it, or return to Standard when it is already on. */
export function cardTarget(current: PromptStance, tapped: PromptStance): PromptStance {
  return current === tapped ? "standard" : tapped;
}

/** Builds the key + card group for the current dock focus. */
export function buildStanceKey(view: StanceView, focus: DockFocus | null): StanceKeyModel {
  const current = defFor(view, view.current);
  const isStandard = view.current === "standard";
  const shortLabel = PHONE_LABELS[view.current];
  const effect = PHONE_EFFECTS[view.current];
  const position = Math.max(
    0,
    view.options.findIndex((option) => option.stance === view.current),
  );
  const name = current?.label ?? "Standard";
  const spokenEffect = isStandard
    ? "no modifiers"
    : `${current?.effect ?? ""}, ${current?.costText ?? ""}`;
  return {
    visible: view.unlocked && focus !== null && PROMPT_FOCUSES.has(focus),
    iconId: current?.iconId ?? "prompt",
    shortLabel,
    effect,
    position,
    isReady: view.tokensFull,
    ariaLabel: `Prompt stance: ${name}, ${spokenEffect}. Tap to switch.`,
    next: nextStance(view),
    cards: view.options
      .filter((option) => option.stance !== "standard")
      .map((option) => ({
        stance: option.stance,
        label: option.label,
        effect: option.effect,
        iconId: option.iconId,
        isPressed: option.stance === view.current,
      })),
  };
}
