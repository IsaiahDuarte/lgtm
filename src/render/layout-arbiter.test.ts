import { describe, expect, it } from "vitest";
import { createInitialState } from "../core/state";
import type { GameState } from "../core/state";
import { dollars, seconds, users } from "../core/units";
import { layoutArbiter } from "./layout-arbiter";
import type { LayoutArbiterSignals } from "./layout-arbiter";

const CALM_SIGNALS: LayoutArbiterSignals = {
  isTakeoverActive: false,
  isJackpotActive: false,
  hasNotice: false,
  isSurgeSummaryActive: false,
  hasTicker: false,
};

function withGolden(state: GameState): GameState {
  return {
    ...state,
    events: {
      ...state.events,
      activeEvent: {
        kind: "golden_prompt",
        id: "g-1",
        phase: "drifting",
        remainingSec: seconds(8),
        durationSec: seconds(12),
        speedMultiplier: 5,
      },
    },
  };
}

function withDm(state: GameState): GameState {
  return {
    ...state,
    squawk: {
      ...state.squawk,
      pendingDmDecision: {
        id: "dm-1",
        kind: "eod_demo",
        sender: "marcus",
        lineId: "dm-eod-demo",
        acceptLabel: "Yes",
        declineLabel: "No",
        createdAtSec: seconds(10),
      },
    },
  };
}

function withSurge(state: GameState): GameState {
  return {
    ...state,
    v6: {
      ...state.v6,
      surge: {
        ...state.v6.surge,
        active: {
          id: "s-1",
          kind: "front_page",
          remainingSec: seconds(30),
          durationSec: seconds(45),
          autoscaleLevel: 1,
          lastAutoscaleAtSec: null,
          choice: null,
          roastSeq: 0,
          roastClockSec: seconds(0),
          usersGained: users(0),
          dollarsGained: dollars(0),
        },
      },
    },
  };
}

describe("layoutArbiter", () => {
  it("reports calm idle state on Act 1 second 0", () => {
    const decision = layoutArbiter(createInitialState(1), CALM_SIGNALS);
    expect(decision).toEqual({
      contextOwner: "none",
      eventOwner: "none",
      statusOwner: "none",
      isGoldenActive: false,
      suppressInformationalToasts: false,
      hideOfferOnPhone: false,
    });
  });

  it("enforces Context Zone priority: Takeover > DM > Surge > Jackpot > Thinking", () => {
    const base = createInitialState(1);
    const thinking: GameState = { ...base, thinkingBubbleText: "Contemplating null…" };
    expect(layoutArbiter(thinking, CALM_SIGNALS).contextOwner).toBe("thinking");

    expect(layoutArbiter(thinking, { ...CALM_SIGNALS, isJackpotActive: true }).contextOwner).toBe(
      "jackpot",
    );

    const surge = withSurge(thinking);
    expect(layoutArbiter(surge, { ...CALM_SIGNALS, isJackpotActive: true }).contextOwner).toBe(
      "surge",
    );

    const dm = withDm(surge);
    expect(layoutArbiter(dm, { ...CALM_SIGNALS, isJackpotActive: true }).contextOwner).toBe("dm");

    expect(
      layoutArbiter(dm, { ...CALM_SIGNALS, isTakeoverActive: true, isJackpotActive: true })
        .contextOwner,
    ).toBe("takeover");
  });

  it("enforces single transient event priority: Takeover > DM > Golden > Surge > Offer > Info", () => {
    const base = createInitialState(1);
    const withNotice = layoutArbiter(base, { ...CALM_SIGNALS, hasNotice: true });
    expect(withNotice.eventOwner).toBe("notice");
    expect(withNotice.hideOfferOnPhone).toBe(false);
    expect(withNotice.suppressInformationalToasts).toBe(false);

    const withOffer: GameState = {
      ...base,
      sprint: { ...base.sprint, activeTicketId: "t-20-q4-demo-polish" },
    };
    const offerDecision = layoutArbiter(withOffer, { ...CALM_SIGNALS, hasNotice: true });
    expect(offerDecision.hideOfferOnPhone).toBe(false);
    expect(offerDecision.suppressInformationalToasts).toBe(true);

    const surge = withSurge(withOffer);
    const surgeDecision = layoutArbiter(surge, { ...CALM_SIGNALS, hasNotice: true });
    expect(surgeDecision.contextOwner).toBe("surge");
    expect(surgeDecision.eventOwner).toBe("none");
    expect(surgeDecision.hideOfferOnPhone).toBe(true);
    expect(surgeDecision.suppressInformationalToasts).toBe(true);

    const golden = withGolden(surge);
    const goldenDecision = layoutArbiter(golden, { ...CALM_SIGNALS, hasNotice: true });
    expect(goldenDecision.eventOwner).toBe("golden");
    expect(goldenDecision.isGoldenActive).toBe(true);
    expect(goldenDecision.suppressInformationalToasts).toBe(true);
    expect(goldenDecision.hideOfferOnPhone).toBe(true);

    const dmAndGolden = withDm(golden);
    const dmDecision = layoutArbiter(dmAndGolden, { ...CALM_SIGNALS, hasNotice: true });
    expect(dmDecision.eventOwner).toBe("dm");
    expect(dmDecision.isGoldenActive).toBe(true);
    expect(dmDecision.suppressInformationalToasts).toBe(true);
    expect(dmDecision.hideOfferOnPhone).toBe(true);

    const takeoverDecision = layoutArbiter(dmAndGolden, {
      ...CALM_SIGNALS,
      isTakeoverActive: true,
      hasNotice: true,
    });
    expect(takeoverDecision.contextOwner).toBe("takeover");
    expect(takeoverDecision.eventOwner).toBe("none");
    expect(takeoverDecision.hideOfferOnPhone).toBe(true);
    expect(takeoverDecision.suppressInformationalToasts).toBe(true);
  });

  it("merges Status Row on phone: Ops Strip wins only when urgent ops actions are live in Era 2+", () => {
    const act1 = createInitialState(1);
    expect(layoutArbiter(act1, { ...CALM_SIGNALS, hasTicker: true }).statusOwner).toBe("ticker");

    const act2Active: GameState = {
      ...act1,
      clock: { ...act1.clock, act: 2 },
      v6: {
        ...act1.v6,
        quirks: { ...act1.v6.quirks, mergeLordRemainingSec: seconds(15) },
      },
    };
    expect(layoutArbiter(act2Active, { ...CALM_SIGNALS, hasTicker: true }).statusOwner).toBe("ops");
  });
});
