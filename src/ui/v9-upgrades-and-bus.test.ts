import { describe, expect, it } from "vitest";
import { getUpgradeDef } from "../core/content/catalog";
import { createInitialState } from "../core/state";
import type { GameState } from "../core/state";
import { upgradeIconId } from "./upgrade-icons";
import { buildUpgradeRow } from "./upgrade-model";
import { upgradeEraTag } from "./upgrades-row";
import {
  openSeatSheetViaBus,
  registerV9OverlayHandlers,
  triggerBatchSkimViaBus,
  triggerPromptLatchViaBus,
} from "./v9-sheet-bus";

describe("V9 upgrades metadata, ticket gates, and icons", () => {
  it("locks prompt_latch and pair_agent_lite at Act 1 t=0 until unlockAfterTickets is reached", () => {
    const t0 = createInitialState(7);
    const latchDef = getUpgradeDef("prompt_latch");
    const pairDef = getUpgradeDef("pair_agent_lite");
    expect(latchDef).toBeDefined();
    expect(pairDef).toBeDefined();
    if (!latchDef || !pairDef) return;

    const latchAt0 = buildUpgradeRow(t0, latchDef);
    expect(latchAt0.locked).toBe(true);
    expect(latchAt0.lockReason).toBe("Ship 4 PRs");

    const pairAt0 = buildUpgradeRow(t0, pairDef);
    expect(pairAt0.locked).toBe(true);
    expect(pairAt0.lockReason).toBe("Ship 6 PRs");

    const after4: GameState = {
      ...t0,
      stats: { ...t0.stats, ticketsShipped: 4 },
    };
    expect(buildUpgradeRow(after4, latchDef).locked).toBe(false);
  });

  it("maps V9 upgrades to Opus spec icons and Era 3 / Endless tags", () => {
    const ids = [
      ["prompt_latch", "lock"],
      ["extra_org_seat", "users"],
      ["fine_tune_reviewer", "eye"],
      ["squad_unlock", "upg-team"],
    ] as const;
    for (const [id, expectedIcon] of ids) {
      const def = getUpgradeDef(id);
      expect(def, id).toBeDefined();
      if (def) expect(upgradeIconId(def), id).toBe(expectedIcon);
    }
    expect(upgradeEraTag("extra_org_seat")).toBe("Era 3");
    expect(upgradeEraTag("fine_tune_reviewer")).toBe("Era 3");
    expect(upgradeEraTag("squad_unlock")).toBe("Endless");
    expect(upgradeEraTag("prompt_latch")).toBeUndefined();
  });
});

describe("v9-sheet-bus", () => {
  it("routes seat opener and shortcut triggers while registered and cleans up on unregister", () => {
    const opened: string[] = [];
    const unregister = registerV9OverlayHandlers({
      openSeatSheet: (seatId) => {
        opened.push(seatId);
      },
      openPlaybooksSheet: () => undefined,
      openOkrModal: () => undefined,
      togglePromptLatch: () => true,
      batchSkim: () => true,
    });
    openSeatSheetViaBus("seat-reviewer-1");
    expect(opened).toEqual(["seat-reviewer-1"]);
    expect(triggerPromptLatchViaBus()).toBe(true);
    expect(triggerBatchSkimViaBus()).toBe(true);

    unregister();
    openSeatSheetViaBus("seat-coder-1");
    expect(opened).toEqual(["seat-reviewer-1"]);
    expect(triggerPromptLatchViaBus()).toBe(false);
    expect(triggerBatchSkimViaBus()).toBe(false);
  });
});
