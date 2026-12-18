import { describe, expect, it } from "vitest";
import { getStoryTicketsForAct } from "../core/content/catalog";
import { CORE_TUNING } from "../core/content/events";
import type { GameState } from "../core/state";
import { hunkCount, seconds, xp } from "../core/units";
import { DOCK_BASE as base, GOLDEN, hunk, reviewingHunk, withHunks } from "./dock-fixtures";
import { buildDockModel } from "./dock-model";
import { queuedBadgeText } from "./dock-offer";
import { availableBossIds } from "./objective-model";

describe("buildDockModel: persistent offer queue", () => {
  const story = getStoryTicketsForAct(1).map((ticket) => ticket.id);
  const reached: GameState = {
    ...base,
    sprint: { ...base.sprint, activeTicketId: "t-20-q4-demo-polish" },
  };
  const bossOffer = {
    command: { type: "StartBoss", bossId: "act1_quarter_end_demo" },
    queuedCount: 1,
    isStartable: true,
  };

  it("offers nothing at second 0, then promotion when Act 1 is done", () => {
    expect(buildDockModel(base).offer).toBeNull();
    const ready: GameState = {
      ...base,
      currencies: { ...base.currencies, xp: xp(CORE_TUNING.economy.act1PromotionXpRequired) },
      sprint: { ...base.sprint, shippedTicketIds: story },
    };
    expect(buildDockModel(ready).offer).toMatchObject({
      label: "Get promoted to Act 2",
      command: { type: "AdvanceToAct2" },
    });
  });

  it("never blinks the boss offer across prompt / lgtm / reviewing / commit states", () => {
    const states: readonly GameState[] = [
      reached,
      withHunks(reached, [hunk("streaming", 0.5)]),
      withHunks(reached, [hunk("pending")]),
      withHunks(reached, [reviewingHunk(1, 3)]),
      { ...reached, editor: { ...reached.editor, hunksAcceptedSinceLastCommit: hunkCount(1) } },
    ];
    const focuses = states.map((state) => {
      const model = buildDockModel(state);
      return model.secondary?.focus === "reviewing" ? "reviewing" : model.primary.focus;
    });
    expect(focuses).toEqual(["prompt", "streaming", "lgtm", "reviewing", "commit"]);
    for (const state of states) expect(buildDockModel(state).offer).toMatchObject(bossOffer);
  });

  it("keeps the chip steady (but inert) through a Golden Prompt, hidden only under a takeover", () => {
    const golden: GameState = {
      ...reached,
      events: { ...reached.events, activeEvent: GOLDEN },
    };
    expect(buildDockModel(golden).offer).toMatchObject({ ...bossOffer, isStartable: false });
    expect(buildDockModel({ ...reached, bossRetryCooldownSec: seconds(5) }).offer).toBeNull();
  });

  it("queues promotion ahead of an unlocked boss and counts both", () => {
    const both: GameState = {
      ...reached,
      currencies: { ...reached.currencies, xp: xp(CORE_TUNING.economy.act1PromotionXpRequired) },
      sprint: { ...reached.sprint, shippedTicketIds: story },
    };
    const bosses = availableBossIds(both);
    expect(bosses.length).toBeGreaterThan(0);
    expect(buildDockModel(both).offer).toMatchObject({
      command: { type: "AdvanceToAct2" },
      queuedCount: 1 + bosses.length,
    });
    expect(queuedBadgeText(2)).toBe("+1 queued");
    expect(queuedBadgeText(1)).toBeNull();
  });
});
