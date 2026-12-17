import { describe, expect, it } from "vitest";
import { createInitialSquawkState } from "../squawk-types";
import { validateSquawkState } from "./validate-squawk";

function expectFieldRejects(
  wrap: (obj: Record<string, unknown>) => Record<string, unknown>,
  valid: Record<string, unknown>,
  badFields: Record<string, unknown>,
): void {
  const defaults = createInitialSquawkState();
  for (const [key, badVal] of Object.entries(badFields)) {
    const result = validateSquawkState(wrap({ ...valid, [key]: badVal }), defaults);
    expect(result.ok, `expected ${key} to fail`).toBe(false);
  }
}

describe("validateSquawkState field-level coverage", () => {
  const defaults = createInitialSquawkState();

  it("rejects invalid channel, message, banner, dm decision, and roster fields", () => {
    expect(validateSquawkState({ channels: "bad" }, defaults).ok).toBe(false);
    expect(validateSquawkState({ channels: { "dm:nobody": {} } }, defaults).ok).toBe(false);
    expect(validateSquawkState({ channels: { general: "bad" } }, defaults).ok).toBe(false);
    expect(validateSquawkState({ channels: { general: { unreadCount: "x" } } }, defaults).ok).toBe(
      false,
    );
    expect(validateSquawkState({ channels: { general: { mentionCount: "x" } } }, defaults).ok).toBe(
      false,
    );
    expect(validateSquawkState({ channels: { general: { messages: ["x"] } } }, defaults).ok).toBe(
      false,
    );
    expect(validateSquawkState({ channels: { general: { messages: null } } }, defaults).ok).toBe(
      false,
    );

    expectFieldRejects(
      (msg) => ({ channels: { general: { unreadCount: 0, mentionCount: 0, messages: [msg] } } }),
      {
        id: "m1",
        sender: "dana",
        lineId: "l1",
        vars: { a: 1 },
        createdAtSec: 1,
        reactions: { rocket: 1 },
      },
      {
        id: 1,
        sender: "bogus",
        lineId: 1,
        vars: "bad",
        createdAtSec: "x",
        reactions: "bad",
      },
    );

    expect(
      validateSquawkState(
        {
          channels: {
            general: {
              messages: [
                {
                  id: "m1",
                  sender: "dana",
                  lineId: "l1",
                  vars: { constructor: "x" },
                  createdAtSec: 1,
                  reactions: {},
                },
              ],
            },
          },
        },
        defaults,
      ).ok,
    ).toBe(false);

    expect(
      validateSquawkState(
        {
          channels: {
            general: {
              messages: [
                {
                  id: "m1",
                  sender: "dana",
                  lineId: "l1",
                  vars: { bad: {} },
                  createdAtSec: 1,
                  reactions: {},
                },
              ],
            },
          },
        },
        defaults,
      ).ok,
    ).toBe(false);

    expect(validateSquawkState({ roster: "bad" }, defaults).ok).toBe(false);
    expect(validateSquawkState({ roster: { dana: "asleep" } }, defaults).ok).toBe(false);
    expect(validateSquawkState({ activeBanners: ["bad"] }, defaults).ok).toBe(false);

    expectFieldRejects(
      (banner) => ({ activeBanners: [banner] }),
      {
        id: "b1",
        messageId: "m1",
        channelId: "general",
        sender: "dana",
        lineId: "l1",
        vars: { a: "ok" },
        count: 1,
        createdAtSec: 1,
        priority: "normal",
      },
      {
        id: 1,
        messageId: 1,
        channelId: 9,
        sender: "bogus",
        lineId: 1,
        vars: "bad",
        count: "x",
        createdAtSec: "x",
        priority: "bogus",
      },
    );

    expect(validateSquawkState({ pendingDmDecision: "bad" }, defaults).ok).toBe(false);
    expectFieldRejects(
      (dm) => ({ pendingDmDecision: dm }),
      {
        id: "d1",
        kind: "review_request",
        sender: "priya",
        lineId: "l1",
        vars: { n: 1 },
        acceptLabel: "Yes",
        declineLabel: "No",
        createdAtSec: 1,
      },
      {
        id: 1,
        kind: "bogus",
        sender: "bogus",
        lineId: 1,
        vars: "bad",
        acceptLabel: 1,
        declineLabel: 1,
        createdAtSec: "x",
      },
    );

    expect(validateSquawkState({ lastCalmBannerAtSec: "x" }, defaults).ok).toBe(false);
    expect(validateSquawkState({ lastRateLimitChatterAtSec: "x" }, defaults).ok).toBe(false);
  });
});
