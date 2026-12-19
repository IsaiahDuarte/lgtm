import { describe, expect, it } from "vitest";
import { createBootNoticeOrder } from "./main-chrome";

describe("createBootNoticeOrder (P0-8 corrupt-save / offline summary ordering)", () => {
  it("opens Offline Summary immediately when there is no corrupt-save warning", () => {
    let shown = 0;
    createBootNoticeOrder(false, () => {
      shown += 1;
    });
    expect(shown).toBe(1);
  });

  it("defers Offline Summary while a corrupt-save warning is active, then opens once dismissed", () => {
    let shown = 0;
    const order = createBootNoticeOrder(true, () => {
      shown += 1;
    });
    expect(shown).toBe(0);

    order.onCorruptDismissed(false);
    expect(shown).toBe(1);

    order.onCorruptDismissed(false);
    expect(shown).toBe(1);
  });

  it("waits for an open Settings dialog to close before opening Offline Summary", () => {
    let shown = 0;
    const pending: (() => void)[] = [];
    const order = createBootNoticeOrder(true, () => {
      shown += 1;
    });

    order.onCorruptDismissed(true, (run) => {
      pending.push(run);
    });
    expect(shown).toBe(0);
    expect(pending).toHaveLength(1);

    pending[0]?.();
    expect(shown).toBe(1);
  });
});
