import { describe, expect, it } from "vitest";
import { createInitialState } from "../state";
import type { GameState } from "../state";
import { arr, dollars, seconds, users } from "../units";
import { applyOfflineCatchup, formatOfflineDollars } from "./offline";

describe("formatOfflineDollars", () => {
  it("formats offline ARR cleanly using the shared K..Dc compact dollar ladder", () => {
    expect(formatOfflineDollars(0)).toBe("$0");
    expect(formatOfflineDollars(420)).toBe("$420");
    expect(formatOfflineDollars(307_803)).toBe("$308K");
    expect(formatOfflineDollars(2_310_000)).toBe("$2.31M");
    expect(formatOfflineDollars(1.234e21)).toBe("$1.23Sx");
    expect(formatOfflineDollars(1e33)).toBe("$1.00Dc");
    expect(formatOfflineDollars(1e36)).toBe("$1.00e36");
    expect(formatOfflineDollars(Number.NaN)).toBe("$0");
  });
});

describe("applyOfflineCatchup Squawk digest formatting", () => {
  it("passes compact formatted dollars (never raw integers) for the pagerbell ARR placeholder", () => {
    const base = createInitialState(77);
    const earning: GameState = {
      ...base,
      product: {
        users: users(50_000),
        arr: arr(50_000_000),
        dollarsPerSec: dollars(200),
      },
    };
    const result = applyOfflineCatchup(earning, seconds(3600));
    const messages = Object.values(result.state.squawk.channels).flatMap(
      (channel) => channel.messages,
    );
    const digest = messages.find((msg) => msg.vars?.["arr"] !== undefined);
    expect(digest).toBeDefined();
    const arrVar = digest?.vars?.["arr"];
    expect(typeof arrVar).toBe("string");
    expect(arrVar).toMatch(/^\$\d+(?:\.\d+)?[KMBTQSOND][a-z]?$/);
    expect(arrVar).not.toMatch(/^\$\d{4,}$/);
  });
});
