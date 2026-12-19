import { describe, expect, it } from "vitest";
import type { ComboView } from "../core/selectors/v6-selectors";
import {
  comboChipText,
  comboLostText,
  comboPaint,
  comboTierUpText,
  isTierUp,
  withComboChip,
} from "./combo-model";
import { WAIT, dockPrimary } from "./dock-types";

function combo(patch: Partial<ComboView> = {}): ComboView {
  return {
    visible: true,
    count: 5,
    mult: 2.4,
    text: "x2.4",
    tier: 1,
    fill01: 0.35,
    isHot: false,
    bestCombo: 5,
    ...patch,
  };
}

describe("combo-model", () => {
  it("hides the chip below count 2 and clamps rail fill into 0.000..1.000", () => {
    const hidden = comboPaint(combo({ visible: false, count: 1, mult: 1, tier: 0, fill01: -0.2 }));
    expect(hidden).toEqual({ visible: false, chip: null, tier: "0", fill: "0.000", isHot: false });

    const hot = comboPaint(combo({ mult: 5, tier: 5, fill01: 1.5, isHot: true }));
    expect(hot).toEqual({ visible: true, chip: "×5.0", tier: "5", fill: "1.000", isHot: true });
  });

  it("formats tier-up stamps, break copy (with reduced-motion fallback) and tier rises", () => {
    expect(comboChipText(2.44)).toBe("×2.4");
    expect(comboTierUpText(3, 3)).toBe("COMBO ×3.0");
    expect(comboTierUpText(5, 5)).toBe("×5 MAX");
    expect(comboLostText(2.4, false)).toBe("✗ ×2.4");
    expect(comboLostText(2.4, true)).toBe("Combo lost");
    expect(isTierUp(1, 3)).toBe(true);
    expect(isTierUp(3, 3)).toBe(false);
    expect(isTierUp(3, 1)).toBe(false);
  });

  it("injects the live combo chip into primary actions except done, updating aria-label", () => {
    const prompt = dockPrimary("prompt", "Prompt", "2 changes left", { kind: "prompt" });
    const withChip = withComboChip(prompt, combo({ mult: 3.2, tier: 3 }));
    expect(withChip.streak).toBe("×3.2");
    expect(withChip.ariaLabel).toContain("Prompt combo ×3.2");

    const lgtm = dockPrimary("lgtm", "LGTM", "", WAIT, { streak: "×1.2" });
    const replaced = withComboChip(lgtm, combo({ mult: 2.5, tier: 1 }));
    expect(replaced.streak).toBe("×2.5");
    expect(replaced.ariaLabel).toContain("combo ×2.5");

    const preserved = withComboChip(lgtm, combo({ count: 2, mult: 1.0, tier: 0 }));
    expect(preserved.streak).toBe("×1.2");

    const done = dockPrimary("done", "All tickets shipped", "", WAIT);
    expect(withComboChip(done, combo()).streak).toBeNull();
    expect(withComboChip(prompt, combo({ visible: false })).streak).toBeNull();
  });
});
