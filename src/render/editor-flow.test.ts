import { describe, expect, it } from "vitest";
import type { FlowState } from "../core/state";
import { ratio, seconds } from "../core/units";
import { flowMugModel } from "./editor-flow";

function makeFlow(patch: Partial<FlowState> = {}): FlowState {
  return {
    meter: ratio(0),
    activeRemainingSec: seconds(0),
    durationSec: seconds(15),
    ...patch,
  };
}

describe("flowMugModel", () => {
  it("formats idle and charging meter states with empty ringText", () => {
    const idle = flowMugModel(makeFlow());
    expect(idle.fill).toBe("0");
    expect(idle.isReady).toBe(false);
    expect(idle.isActive).toBe(false);
    expect(idle.text).toBe("0%");
    expect(idle.ringText).toBe("");

    const charging = flowMugModel(makeFlow({ meter: ratio(0.64) }));
    expect(charging.fill).toBe("0.64");
    expect(charging.isReady).toBe(false);
    expect(charging.text).toBe("64%");
    expect(charging.ringText).toBe("");
  });

  it("marks full meter as ready without ring countdown text", () => {
    const ready = flowMugModel(makeFlow({ meter: ratio(1) }));
    expect(ready.isReady).toBe(true);
    expect(ready.isActive).toBe(false);
    expect(ready.text).toBe("100%");
    expect(ready.ringText).toBe("");
  });

  it("exposes live rounded-up seconds in ringText while Flow State is active", () => {
    const active = flowMugModel(
      makeFlow({ activeRemainingSec: seconds(11.2), durationSec: seconds(15) }),
    );
    expect(active.isActive).toBe(true);
    expect(active.isReady).toBe(false);
    expect(active.text).toBe("12s");
    expect(active.ringText).toBe("12");
    expect(active.fill).toBe("0.747");
    expect(active.label).toContain("12 seconds left");
  });
});
