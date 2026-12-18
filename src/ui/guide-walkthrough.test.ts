import { describe, expect, it } from "vitest";
import {
  clampWalkthroughStep,
  WALKTHROUGH_BONUS,
  WALKTHROUGH_STEPS,
  WALKTHROUGH_TARGET_ICONS,
  walkthroughAnnouncement,
  walkthroughHeaderTitle,
} from "./guide-walkthrough";
import { isSpriteIconId } from "./icon-ids";

describe("guide-walkthrough", () => {
  it("builds 6 core walkthrough steps plus the Flow State bonus tip", () => {
    expect(WALKTHROUGH_STEPS).toHaveLength(6);
    expect(WALKTHROUGH_BONUS?.id).toBe("first-flow");
    for (const iconId of Object.values(WALKTHROUGH_TARGET_ICONS)) {
      expect(isSpriteIconId(iconId)).toBe(true);
    }
  });

  it("clamps step indices and formats titles and polite announcements", () => {
    expect(clampWalkthroughStep(-2)).toBe(0);
    expect(clampWalkthroughStep(0)).toBe(0);
    expect(clampWalkthroughStep(5)).toBe(5);
    expect(clampWalkthroughStep(99)).toBe(5);

    expect(walkthroughHeaderTitle(0)).toBe("Walkthrough · 1/6");
    expect(walkthroughHeaderTitle(5)).toBe("Walkthrough · 6/6");
    expect(walkthroughAnnouncement(0)).toContain("Step 1 of 6:");
    expect(walkthroughAnnouncement(5)).toContain("Step 6 of 6:");
  });
});
