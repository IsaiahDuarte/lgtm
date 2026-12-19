import { describe, expect, it } from "vitest";
import type { DomainEvent } from "./core/events";
import { createInitialState } from "./core/state";
import type { GameState } from "./core/state";
import { arr, dollars, ratio, seconds, users } from "./core/units";
import { createSoundDispatcher } from "./main-sound";
import * as v6m from "./main-sound-v6";
import type { SoundPlayer } from "./main-sound-v6";
import { createAudioEngineWithFactory } from "./platform/audio-engine";
import type { AudioContextLike, SoundChannel, SoundPatch } from "./platform/audio-engine";
import { comboSnapSeed, playLgtmSnap } from "./platform/audio-patches-core";
import { playChallengeFailed, playMergeResolved } from "./platform/audio-patches-events";
import { V6_ALT_SEED } from "./platform/audio-patches-juice";
import { isV6SoundActionName, playDeployWhoosh, V6_SOUND_PATCHES } from "./platform/audio-sounds";
import { createHaptics } from "./platform/haptics";
import type { HapticPattern, V6HapticPattern } from "./platform/haptics";

function createRig() {
  const calls: { channel: SoundChannel; patch: SoundPatch; seed: number; gainScale: number }[] = [];
  const timers: { readonly at: number; readonly run: () => void }[] = [];
  const pulses: V6HapticPattern[] = [];
  const clock = { now: 1000 };
  const player: SoundPlayer = {
    play: (channel, patch, seed = 0, gainScale = 1) => {
      calls.push({ channel, patch, seed, gainScale });
      return true;
    },
  };
  const v6 = v6m.createV6CuePlayer(player, {
    nowMs: () => clock.now,
    schedule: (run, delayMs) => timers.push({ at: clock.now + delayMs, run }),
    haptics: { pulse: (pattern) => pulses.push(pattern) },
  });
  const advance = (ms: number) => {
    clock.now += ms;
    for (const t of timers.splice(0).sort((a, b) => a.at - b.at)) {
      if (t.at <= clock.now) t.run();
      else timers.push(t);
    }
  };
  const played = () => calls.map((x) => nameOf(x.patch));
  return { calls, timers, pulses, clock, player, v6, advance, played };
}

const nameOf = (patch: SoundPatch): string =>
  Object.entries(V6_SOUND_PATCHES).find(([, c]) => c.patch === patch)?.[0] ?? "legacy";
const [d0, s0, u0] = [dollars(0), seconds(0), users(0)];
const accepted = (hunkId: string): DomainEvent => ({
  type: "HunkAccepted",
  hunkId,
  viaLgtm: true,
  hadBug: false,
  bountyDollars: d0,
});
const crit = (hunkId: string, primed?: boolean): DomainEvent => ({
  type: "HunkCritted",
  hunkId,
  bonusDollars: d0,
  creditGranted: 2,
  comboCount: 12,
  ...(primed === true ? { primed: true } : {}),
});
const jpEv: DomainEvent = {
  type: "ShipJackpot",
  ticketId: "t_01",
  multiplier: 10,
  bonusDollars: d0,
};
const tierUp: DomainEvent = {
  type: "ComboChanged",
  comboCount: 15,
  multiplier: 2.5,
  broken: false,
};
const broke: DomainEvent = { type: "ComboChanged", comboCount: 0, multiplier: 1, broken: true };
const withCombo = (comboCount: number): GameState => {
  const base = createInitialState(3);
  return { ...base, editor: { ...base.editor, comboCount } };
};
const routeTag = (ev: DomainEvent): string | null => {
  const res = v6m.routeV6EventCue(ev);
  if (res === null) return null;
  if (res.length === 0) return "-";
  return res
    .map((c) => `${c.name}:${String(c.seed)}${c.delayMs ? `@${String(c.delayMs)}` : ""}`)
    .join("+");
};

describe("routeV6EventCue", () => {
  it("maps P0, P1, and P2 V6 events to named cues and leaves legacy events alone", () => {
    const odds = { win: ratio(0.65), warn: ratio(0.25), fire: ratio(0.1) };
    const mk = { prId: "p", caption: "", bonusDollars: d0 };
    const vibes = (["win", "warn", "fire"] as const).map((outcome, i): DomainEvent => ({
      type: "VibeCheckRevealed",
      ...mk,
      outcome,
      multiplier: 3 - i,
    }));
    const ends = (["brilliant", "cancelled", "cascade"] as const).map((outcome): DomainEvent => ({
      type: "AutopilotEnded",
      outcome,
      ticketsShipped: 2,
      dollarsEarned: d0,
      bugsShipped: 0,
    }));
    const events: readonly DomainEvent[] = [
      tierUp,
      broke,
      crit("h1"),
      crit("h2", true),
      { type: "OneShotLanded", hunkId: "h", creditGranted: 5, bonusDollars: d0 },
      jpEv,
      { type: "LayoffBlitzStarted", durationSec: s0, cashMultiplier: 3 },
      { type: "GoldenPromptMissed", eventId: "g" },
      accepted("h1"),
      { type: "VibeCheckStarted", prId: "p", odds, revealInSec: s0 },
      ...vibes,
      { type: "TestNecromancerBounty", prId: "p", bonusDollars: d0, count: 3 },
      {
        type: "AgentWandered",
        outcome: "viral",
        featureName: "x",
        usersGained: users(40),
        caption: "",
      },
      { type: "AgentWandered", outcome: "broke", featureName: "x", usersGained: u0, caption: "" },
      { type: "CritPrimed", source: "thinking_bubble" },
      { type: "MergeLordActivated", multiplier: 2, durationSec: s0 },
      { type: "SurgeStarted", surgeId: "s", kind: "product_hunt", durationSec: s0 },
      { type: "SurgeStarted", surgeId: "s", kind: "front_page", durationSec: s0 },
      { type: "SurgeAutoscaled", surgeId: "s", level: 3 },
      { type: "PromptStanceChanged", stance: "careful" },
      { type: "PromptStanceChanged", stance: "yolo" },
      { type: "RewriteAvailable" },
      { type: "RewriteBlockSmashed", blockIndex: 0, hitsLeft: 0, smashed: 4, target: 8 },
      { type: "RewriteCompleted", success: true, stacks: 2, throughputMult: 2 },
      { type: "StickerDropped", stickerId: "combo-max" },
      { type: "StickerDropped", stickerId: "jackpot-ten" },
      { type: "AutopilotStarted", durationSec: s0 },
      ...ends,
      { type: "ActAdvanced", from: 1, to: 2, careerLevel: "mid" },
      { type: "ActAdvanced", from: 2, to: 3, careerLevel: "senior" },
      { type: "ActAdvanced", from: 1, to: 1, careerLevel: "junior" },
      { type: "JobHopCompleted", hopNumber: 1, perkId: "signing_bonus" },
    ];
    const expected = [
      `comboTierUp:3 comboBreak:0 critDing:12 critDing:${String(V6_ALT_SEED + 12)} oneShotChord:5`,
      "jackpotRoll:10+jackpotLand:10@1200 layoffBlitz:3 - null vibeDrumroll:0",
      "vibeWin:3 vibeWarn:2 vibeFire:1 necromancerBounty:3 wanderViral:40 - critPrimed:0",
      "mergeLord:2 productHunt:0 surgeFanfare:0 surgeAutoscale:3 stanceSwitch:0 stanceSwitch:3",
      `rewriteReady:0 rewriteSmash:4 rewriteComplete:2 stickerDrop:0 stickerDrop:${String(V6_ALT_SEED)}`,
      `autopilotEngage:0 autopilotEnd:0 autopilotEnd:${String(V6_ALT_SEED)} - eraMorphSwell:0 - null eraMorphSwell:${String(V6_ALT_SEED)}`,
    ].join(" ");
    expect(events.map((ev) => routeTag(ev) ?? "null").join(" ")).toBe(expected);
    expect(v6m.JACKPOT_LAND_DELAY_MS).toBe(1200);
  });
});

describe("V6 limiter, dispatcher, and platform hooks", () => {
  it("enforces sting gate, queue-once, priority override, jackpot delay, gaps, and all 30 cues", () => {
    const rig = createRig();
    expect(rig.v6.playV6Action("vibeWin")).toBe(true);
    rig.advance(100);
    expect(rig.v6.playV6Action("comboTierUp", 1)).toBe(false);
    rig.advance(v6m.BIG_STING_GAP_MS);
    expect(rig.v6.playV6Action("mergeLord")).toBe(true);
    rig.advance(50);
    const blocked = [rig.v6.playV6Action("stickerDrop"), rig.v6.playV6Action("rewriteComplete")];
    expect([blocked, rig.timers.length]).toEqual([[false, false], 1]);
    rig.advance(v6m.BIG_STING_GAP_MS - 50);
    expect(rig.played()).toEqual(["vibeWin", "mergeLord", "stickerDrop"]);
    const over = createRig();
    over.v6.handleEvent(tierUp);
    over.v6.handleEvent(crit("h1"));
    expect([over.played(), over.pulses]).toEqual([["comboTierUp", "critDing"], ["crit"]]);
    const jp = createRig();
    expect(jp.v6.handleEvent(jpEv)).toBe(true);
    jp.advance(v6m.JACKPOT_LAND_DELAY_MS - 1);
    const pre = jp.played();
    jp.advance(1);
    expect([pre, jp.played(), jp.pulses]).toEqual([
      ["jackpotRoll"],
      ["jackpotRoll", "jackpotLand"],
      ["jackpot"],
    ]);
    for (const dt of [0, 400, 400]) {
      if (dt > 0) jp.advance(dt);
      jp.v6.handleEvent(broke);
    }
    expect(jp.played().filter((n) => n === "comboBreak")).toHaveLength(2);
    const names = Object.keys(V6_SOUND_PATCHES).filter(isV6SoundActionName);
    expect(names).toHaveLength(30);
    for (const name of names) {
      const one = createRig();
      expect(one.v6.playV6Action(name, 2), name).toBe(true);
      expect(one.calls[0]?.patch, name).toBe(V6_SOUND_PATCHES[name].patch);
    }
  });

  it("suppresses crit snap, ducks snaps, ladders combo seeds, and routes P1/P2 + autopilot ticks", () => {
    const rig = createRig();
    const dispatch = createSoundDispatcher(rig.player, {
      nowMs: () => rig.clock.now,
      haptics: { pulse: (p) => rig.pulses.push(p) },
    });
    const combo15 = withCombo(15);
    dispatch(crit("h1"), combo15);
    dispatch(accepted("h1"), combo15);
    dispatch(accepted("h2"), combo15);
    expect(rig.calls.map((x) => [nameOf(x.patch), x.gainScale])).toEqual([
      ["critDing", 1],
      ["legacy", v6m.SNAP_DUCK_GAIN],
    ]);
    rig.advance(v6m.SNAP_DUCK_MS);
    dispatch(accepted("h3"), withCombo(6));
    expect(rig.calls[2]).toMatchObject({
      patch: playLgtmSnap,
      seed: comboSnapSeed(6),
      gainScale: 1,
    });
    expect(v6m.cueSeedFor(accepted("h"), withCombo(0), 9)).toBe(9);

    const base = createInitialState(8);
    const auto: GameState = {
      ...base,
      v6: { ...base.v6, autopilot: { ...base.v6.autopilot, phase: "running", ticketsShipped: 4 } },
    };
    const ship: DomainEvent = {
      type: "TicketShipped",
      ticketId: "t_01",
      prId: "p1",
      usersGained: u0,
      arrGained: arr(100),
      escapedBugCount: 0,
    };
    const before = rig.calls.length;
    const seq: readonly [DomainEvent, GameState][] = [
      [ship, auto],
      [ship, base],
      [{ type: "MergeLordProgress", chain: 2, target: 3 }, base],
      [{ type: "RewriteCompleted", success: false, stacks: 0, throughputMult: 1 }, base],
      [{ type: "RewriteBlockSmashed", blockIndex: 1, hitsLeft: 0, smashed: 3, target: 8 }, base],
    ];
    for (const [ev, st] of seq) dispatch(ev, st);
    rig.advance(v6m.BIG_STING_GAP_MS);
    dispatch({ type: "JobHopCompleted", hopNumber: 1, perkId: "signing_bonus" }, base);
    dispatch({ type: "ActAdvanced", from: 2, to: 3, careerLevel: "senior" }, base);
    const tail = rig.calls.slice(before);
    const v6p = V6_SOUND_PATCHES;
    expect(tail.map((x) => x.patch)).toEqual([
      v6p.autopilotTick.patch,
      playDeployWhoosh,
      playMergeResolved,
      playChallengeFailed,
      v6p.rewriteSmash.patch,
      v6p.eraMorphSwell.patch,
    ]);
    expect([tail[0]?.seed, tail[2]?.seed, tail[5]?.seed]).toEqual([4, 2, V6_ALT_SEED]);
    expect(rig.pulses).toEqual(["crit", "rewriteSmash"]);
  });

  it("routes gainScale through an attenuating gain node and respects haptics prefs", () => {
    interface FG {
      readonly gain: { value: number };
      target: unknown;
      connect(d: unknown): unknown;
    }
    const gains: FG[] = [];
    const ok = () => Promise.resolve();
    const ctx: AudioContextLike<FG> = {
      currentTime: 1,
      state: "running",
      destination: {},
      createGain() {
        const node: FG = { gain: { value: 1 }, target: null, connect: (d) => (node.target = d) };
        gains.push(node);
        return node;
      },
      resume: ok,
      close: ok,
    };
    const engine = createAudioEngineWithFactory<FG, AudioContextLike<FG>>(() => ctx);
    const dests: unknown[] = [];
    const patch = (_ctx: unknown, dest: FG) => dests.push(dest);
    const res = [1, 0.5, 0, Number.NaN].map((g) => engine.play("sfx", patch, 1, g));
    expect(res).toEqual([true, true, false, true]);
    const g1 = gains.find((g) => g === dests[1]);
    expect(g1).toMatchObject({ gain: { value: 0.5 }, target: dests[0] });
    const fired: [HapticPattern, number | readonly number[]][] = [];
    const haptics = createHaptics({ backend: { trigger: (p, v) => fired.push([p, v]) } });
    (["crit", "oneShot", "jackpot", "comboBreak", "rewriteSmash"] as const).forEach((p) => {
      haptics.pulse(p);
    });
    haptics.setEnabled(false);
    haptics.pulse("crit");
    expect(fired.map(([, v]) => v)).toEqual([[12], [10, 40, 18], [8, 30, 8, 30, 20], [30], [6]]);
  });
});
