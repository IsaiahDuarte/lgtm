import { describe, expect, it } from "vitest";
import { seconds } from "../core/units";
import type { UnifiedSquawkMessage } from "./squawk-model";
import { normalizeOriginPill } from "./squawk-panel";

function makeEntry(
  channelId: UnifiedSquawkMessage["channelId"],
  originLabel: string,
  originTone: UnifiedSquawkMessage["originTone"],
): UnifiedSquawkMessage {
  return {
    message: {
      id: "msg-1",
      sender: "dana",
      lineId: "sq-start-dana-1",
      createdAtSec: seconds(12),
      reactions: {},
    },
    channelId,
    originLabel,
    originTone,
    isUnread: true,
    isDecision: false,
  };
}

describe("normalizeOriginPill (Squawk [DM] deduplication)", () => {
  it("shortens DM origin pills to DM so sender names are not repeated", () => {
    const dm = makeEntry("dm:dana", "DM · Dana", "dm");
    expect(normalizeOriginPill(dm).originLabel).toBe("DM");
  });

  it("preserves public channel origin pills unchanged", () => {
    const pub = makeEntry("deploys", "#deploys", "deploys");
    expect(normalizeOriginPill(pub).originLabel).toBe("#deploys");
  });
});
