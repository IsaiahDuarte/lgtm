/**
 * Clicker Dock view-model types plus the tiny `dockPrimary` builder shared by `dock-model.ts`,
 * `dock-review.ts` and `dock-offer.ts`. DOM-free so it runs in Vitest (node).
 */
import type { Command } from "../core/commands";
import type { DockFuel } from "./dock-fuel";
import { fuelSpoken } from "./dock-fuel";

/** What pressing the primary does: prompt (hold repeats), run commands in order, or nothing yet. */
export type DockIntent =
  | { readonly kind: "prompt" }
  | {
      readonly kind: "commands";
      readonly commands: readonly Command[];
      /** After the commands land, also open the PR if the ticket is now fully committed. */
      readonly thenOpenPr: boolean;
    }
  | { readonly kind: "wait" };

export type DockFocus =
  | "prompt"
  | "streaming"
  | "lgtm"
  | "commit"
  | "open-pr"
  | "advance-pr"
  | "fix-pr"
  | "limited"
  | "shipping"
  | "done"
  | "autopilot";

export interface DockPrimary {
  readonly focus: DockFocus;
  readonly label: string;
  /** Short payoff chip inside the button (`+$2`, `+XP`), or null. */
  readonly reward: string | null;
  /** Compact LGTM streak chip beside the reward (`×1.2`), or null below a 2-hunk streak. */
  readonly streak: string | null;
  /** One calm line under the label (empty = no second line). */
  readonly sub: string;
  /** Spoken name; always starts with the visible label so "LGTM" etc. stay findable by name. */
  readonly ariaLabel: string;
  readonly intent: DockIntent;
  /** 0..1 fill behind the label (streaming progress); null = no fill. */
  readonly progress: number | null;
  /** Token gauge for prompt-ish states; null elsewhere. */
  readonly fuel: DockFuel | null;
  /** True while V9 Prompt Latch is engaged on the prompt key. */
  readonly latched?: boolean;
}

/** The Review verb beside LGTM: stays on the right from pending through line-by-line review (R). */
export interface DockSecondary {
  readonly focus: "review" | "reviewing";
  readonly hunkId: string;
  readonly label: string;
  /** Payoff chip in the label row (`+XP`). */
  readonly reward: string;
  /** Cost / step line under the label (`-1 ◆`, `Free`, `Need 1 ◆`, `Next line`). */
  readonly sub: string;
  /** Keyboard shortcut shown on the key (`R`). */
  readonly key: string | null;
  readonly ariaLabel: string;
  /** Null while the verb can't run (not enough ◆): the key rests flat and never dispatches. */
  readonly command: Command | null;
  /** 0..1 fill behind the Review key while stepping lines; null before starting. */
  readonly progress: number | null;
}

/** The calm offer chip above the dock (promotion, unlocked bosses) and how many are queued. */
export interface DockOffer {
  readonly label: string;
  readonly command: Command;
  /** Ready offers in the queue, this one included (`2` shows a `+1 queued` badge). */
  readonly queuedCount: number;
  /** False while core would reject the command (a Golden Prompt is live): the chip rests inert. */
  readonly isStartable: boolean;
}

export interface DockModel {
  readonly primary: DockPrimary;
  readonly secondary: DockSecondary | null;
  readonly offer: DockOffer | null;
}

export const WAIT: DockIntent = { kind: "wait" };

/** Intent that runs `commands` in order (optionally opening the PR afterwards). */
export function runCommands(commands: readonly Command[], thenOpenPr = false): DockIntent {
  return { kind: "commands", commands, thenOpenPr };
}

export interface PrimaryExtras {
  readonly progress?: number | null;
  readonly reward?: string | null;
  readonly streak?: string | null;
  readonly fuel?: DockFuel | null;
  readonly latched?: boolean;
}

/** Builds a primary key and its spoken label (`label reward streak. sub. fuel`). */
export function dockPrimary(
  focus: DockFocus,
  label: string,
  sub: string,
  intent: DockIntent,
  extras: PrimaryExtras = {},
): DockPrimary {
  const reward = extras.reward ?? null;
  const streak = extras.streak ?? null;
  const fuel = extras.fuel ?? null;
  const head = [label, reward, streak === null ? null : `streak ${streak}`]
    .filter((part) => part !== null)
    .join(" ");
  const parts = [head, sub, fuel ? fuelSpoken(fuel) : ""];
  const ariaLabel = parts.filter((part) => part !== "").join(". ");
  const progress = extras.progress ?? null;
  return {
    focus,
    label,
    reward,
    streak,
    sub,
    ariaLabel,
    intent,
    progress,
    fuel,
    ...(extras.latched === true ? { latched: true } : {}),
  };
}

/** `-2 ◆` for a token spend, `Free` when the cost is waived. */
export function tokenCostText(count: number): string {
  return count <= 0 ? "Free" : `-${String(Math.ceil(count))} ◆`;
}
