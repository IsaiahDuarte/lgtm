import { describe, expect, it } from "vitest";
import { CORE_TUNING } from "../core/content/events";
import { createInitialState } from "../core/state";
import type { GameState } from "../core/state";
import { dollars, lessons, ratio, seconds, tokens, xp } from "../core/units";
import {
  advanceTutorialProgress,
  CONTEXTUAL_TIPS,
  createTutorialProgress,
  dismissCurrentTutorial,
  INTRO_STEP_COUNT,
  resetTutorialProgress,
  selectTutorialPrompt,
  skipAllTutorial,
} from "./tutorial-model";

const base = createInitialState(19);

describe("tutorial-model intro & veteran guard", () => {
  it("starts at step 0 for fresh players and auto-skips intro for veterans (>= 1 ticket shipped)", () => {
    const fresh = createTutorialProgress(base);
    expect(fresh.step).toBe(0);
    expect(selectTutorialPrompt(fresh, base)?.target).toBe("dock_primary");
    expect(selectTutorialPrompt(fresh, base)?.message).toMatch(/Prompt Code \(Space\)/);

    const veteranState: GameState = {
      ...base,
      stats: { ...base.stats, ticketsShipped: 1 },
    };
    const veteran = createTutorialProgress(veteranState);
    expect(veteran.step).toBe(INTRO_STEP_COUNT);
    expect(selectTutorialPrompt(veteran, veteranState)).toBeNull();
  });

  it("auto-advances through all 4 intro steps on real player actions", () => {
    let prog = createTutorialProgress(base);

    // Step 0 -> 1 on HunkStreamed
    prog = advanceTutorialProgress(prog, base, [
      { type: "HunkStreamed", hunkId: "h1", ticketId: "t1", lineCount: 5 },
    ]);
    expect(prog.step).toBe(1);
    expect(selectTutorialPrompt(prog, base)?.target).toBe("dock_row");

    // Step 1 -> 2 on HunkAccepted
    prog = advanceTutorialProgress(prog, base, [
      {
        type: "HunkAccepted",
        hunkId: "h1",
        viaLgtm: true,
        hadBug: false,
        bountyDollars: dollars(1),
      },
    ]);
    expect(prog.step).toBe(2);
    expect(selectTutorialPrompt(prog, base)?.target).toBe("dock_primary");

    // Step 2 -> 3 on TicketShipped
    prog = advanceTutorialProgress(prog, base, [
      {
        type: "TicketShipped",
        ticketId: "t1",
        prId: "pr1",
        usersGained: base.product.users,
        arrGained: base.product.arr,
        escapedBugCount: 0,
      },
    ]);
    expect(prog.step).toBe(3);
    // Step 3 waits until an upgrade is affordable
    expect(selectTutorialPrompt(prog, base)).toBeNull();
    const richState: GameState = {
      ...base,
      currencies: { ...base.currencies, dollars: dollars(500) },
    };
    expect(selectTutorialPrompt(prog, richState)?.target).toBe("upgrade_first");

    // Step 3 -> INTRO_STEP_COUNT on UpgradePurchased
    prog = advanceTutorialProgress(prog, richState, [
      { type: "UpgradePurchased", category: "tools", upgradeId: "faster_prompts", newLevel: 1 },
    ]);
    expect(prog.step).toBe(INTRO_STEP_COUNT);
  });
});

describe("tutorial-model contextual unlock tips & replay", () => {
  it("triggers all 7 contextual tips only after intro and persists dismissals via tipId", () => {
    expect(CONTEXTUAL_TIPS).toHaveLength(7);
    const afterIntro = { ...createTutorialProgress(base), step: INTRO_STEP_COUNT };

    const xpState: GameState = { ...base, currencies: { ...base.currencies, xp: xp(10) } };
    const p1 = advanceTutorialProgress(afterIntro, xpState, []);
    expect(p1.activeTip).toBe("tip_xp_skills");
    expect(selectTutorialPrompt(p1, xpState)?.showGotIt).toBe(true);

    const { next: p1Dismissed, dismissedTipId } = dismissCurrentTutorial(p1);
    expect(dismissedTipId).toBe("tip_xp_skills");
    expect(p1Dismissed.activeTip).toBeNull();

    // Once stored in state.tutorial.dismissedTips, tip_xp_skills does not fire again
    const dismissedState: GameState = {
      ...xpState,
      tutorial: { ...xpState.tutorial, dismissedTips: ["tip_xp_skills"] },
      flow: { meter: ratio(1), activeRemainingSec: seconds(0), durationSec: seconds(12) },
    };
    const p2 = advanceTutorialProgress(p1Dismissed, dismissedState, []);
    expect(p2.activeTip).toBe("tip_flow_mug");

    // Rate limit, lessons, trophy, promotion, yolo triggers
    const promoState: GameState = {
      ...base,
      currencies: {
        ...base.currencies,
        tokens: tokens(1),
        lessons: lessons(1),
        xp: CORE_TUNING.economy.act1PromotionXpRequired,
      },
      stats: { ...base.stats, ticketsShipped: CORE_TUNING.economy.act1CompletionTickets },
      achievements: ["button_is_blue"],
      upgrades: { ...base.upgrades, tools: { yolo_mode_unlock: 1 } },
      tutorial: {
        ...base.tutorial,
        dismissedTips: [
          "tip_xp_skills",
          "tip_flow_mug",
          "tip_rate_limit",
          "tip_lessons_practices",
          "tip_trophy",
          "tip_promotion",
        ],
      },
    };
    const pYolo = advanceTutorialProgress(afterIntro, promoState, []);
    expect(pYolo.activeTip).toBe("tip_yolo");
  });

  it("supports Skip tips and Replay guided tips cleanly", () => {
    const skipped = skipAllTutorial(createTutorialProgress(base));
    expect(selectTutorialPrompt(skipped, base)).toBeNull();

    const replayed = resetTutorialProgress();
    expect(replayed.step).toBe(0);
    expect(replayed.skipped).toBe(false);
    expect(replayed.replayMode).toBe(true);
    expect(selectTutorialPrompt(replayed, base)?.key).toBe("intro:0");
  });
});
