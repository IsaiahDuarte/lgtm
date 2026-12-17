import { describe, expect, it } from "vitest";
import { createMemoryStorage, createStorageAdapter } from "../platform/storage";
import { DEFAULT_DEBUG_PARAMS } from "./debug-params";
import { createDevActState, DEV_ACT3_PERK_ID } from "./dev-act";
import { loadSlotForShell } from "./shell-boot";

describe("createDevActState", () => {
  it("keeps Act 1 as the normal fresh game", () => {
    const state = createDevActState(7, 1);
    expect(state.clock.act).toBe(1);
    expect(state.clock.careerLevel).toBe("junior");
    expect(state.sprint.shippedTicketIds).toEqual([]);
  });

  it("boots Act 2 as a promoted Mid level at Bluefin with Act 1 shipped", () => {
    const state = createDevActState(7, 2);
    expect(state.clock.act).toBe(2);
    expect(state.clock.careerLevel).toBe("mid");
    expect(state.sprint.activeTicketId?.startsWith("t2-")).toBe(true);
    expect(state.currencies.dollars).toBeGreaterThan(0);
    expect(state.product.dollarsPerSec).toBeGreaterThan(0);
    expect(state.jobHopOffer).toBeNull();
    expect(state.boss).toBeNull();
  });

  it("boots Act 3 at Sprout after a real job hop", () => {
    const state = createDevActState(7, 3);
    expect(state.clock.act).toBe(3);
    expect(state.clock.careerLevel).toBe("senior");
    expect(state.prestige.hops).toBe(1);
    expect(state.prestige.perks).toEqual([DEV_ACT3_PERK_ID]);
    expect(state.model.activeModelId).toBe("quill-agent");
    expect(state.sprint.activeTicketId?.startsWith("t3-")).toBe(true);
    expect(state.jobHopOffer).toBeNull();
  });

  it("is deterministic per seed", () => {
    expect(createDevActState(11, 3)).toEqual(createDevActState(11, 3));
  });
});

describe("loadSlotForShell ?act= dev boot", () => {
  it("initializes the requested act on a dev jump without touching storage", () => {
    const storage = createStorageAdapter({ storage: createMemoryStorage(), nowMs: () => 0 });
    const params = { ...DEFAULT_DEBUG_PARAMS, startAct: 3 as const };
    const loaded = loadSlotForShell(1, storage, 0, 42, params, true);
    expect(loaded.state.clock.act).toBe(3);
    expect(loaded.offlineSummary).toBeNull();
    const ignored = loadSlotForShell(1, storage, 0, 42, params, false);
    expect(ignored.state.clock.act).toBe(1);
  });
});
