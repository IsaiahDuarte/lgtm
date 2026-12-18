import { describe, expect, it } from "vitest";
import { EVENTS_TUNING } from "../content/events";
import { createInitialState } from "../state";
import { step } from "../step";
import { arr, ratio, seconds, users } from "../units";

describe("events, Flow State, Golden Prompt, and incidents", () => {
  it("triggers and expires Flow State cleanly", () => {
    const base = createInitialState(1);
    expect(step(base, { type: "TriggerFlowState" }).events[0]).toEqual({
      type: "CommandRejected",
      commandType: "TriggerFlowState",
      reason: "invalid_state",
    });

    const fullMeter = { ...base, flow: { ...base.flow, meter: ratio(1) } };
    const started = step(fullMeter, { type: "TriggerFlowState" });
    expect(started.events.some((e) => e.type === "FlowStateActivated")).toBe(true);
    expect(started.state.flow.meter).toBe(0);
    expect(started.state.flow.activeRemainingSec).toBe(EVENTS_TUNING.flow.baseDurationSec);

    expect(step(started.state, { type: "TriggerFlowState" }).events[0]).toEqual({
      type: "CommandRejected",
      commandType: "TriggerFlowState",
      reason: "already_active",
    });

    const ended = step(started.state, { type: "Tick", dt: seconds(15) });
    expect(ended.events.some((e) => e.type === "FlowStateEnded")).toBe(true);
    expect(ended.state.flow.activeRemainingSec).toBe(0);
  });

  it("spawns Golden Prompt after 3s warning, awards bonus on tap, and reschedules after expiry", () => {
    const base = {
      ...createInitialState(2),
      stats: { ...createInitialState(2).stats, ticketsShipped: 1, careerTicketsShipped: 1 },
    };
    const warned = step(base, {
      type: "Tick",
      dt: seconds(base.events.nextGoldenPromptAtSec + 1),
    });
    expect(
      warned.events.some((e) => e.type === "EventWarningIssued" && e.kind === "golden_prompt"),
    ).toBe(true);
    expect(warned.state.events.pendingWarning?.kind).toBe("golden_prompt");

    const spawned = step(warned.state, { type: "Tick", dt: seconds(4) });
    expect(spawned.events.some((e) => e.type === "GoldenPromptSpawned")).toBe(true);
    expect(spawned.state.events.activeEvent?.kind).toBe("golden_prompt");

    const tapped = step(spawned.state, { type: "TapGoldenPrompt" });
    expect(tapped.events.some((e) => e.type === "GoldenPromptActivated")).toBe(true);
    expect(tapped.state.currencies.dollars).toBeGreaterThanOrEqual(
      EVENTS_TUNING.goldenPrompt.minBonusDollars,
    );
    expect(tapped.state.stats.goldenPromptsTapped).toBe(1);

    expect(step(tapped.state, { type: "TapGoldenPrompt" }).events[0]).toEqual({
      type: "CommandRejected",
      commandType: "TapGoldenPrompt",
      reason: "already_active",
    });

    const finished = step(tapped.state, { type: "Tick", dt: seconds(12) });
    expect(finished.events.some((e) => e.type === "GoldenPromptEnded")).toBe(true);
    expect(finished.state.events.activeEvent).toBeNull();
    expect(finished.state.events.nextGoldenPromptAtSec).toBeGreaterThan(
      finished.state.clock.elapsedSec,
    );
  });

  it("fires scripted first incident once and enforces non-overlapping events during Golden Prompt", () => {
    const base = createInitialState(3);
    const duringGp = {
      ...base,
      clock: { ...base.clock, elapsedSec: seconds(750) },
      stats: { ...base.stats, ticketsShipped: 6 },
      events: {
        ...base.events,
        activeEvent: {
          kind: "golden_prompt" as const,
          id: "gp-1",
          phase: "active" as const,
          remainingSec: seconds(5),
          durationSec: seconds(10),
          speedMultiplier: 5,
        },
      },
    };
    // Incident must wait while Golden Prompt is active
    const tick1 = step(duringGp, { type: "Tick", dt: seconds(2) });
    expect(tick1.state.events.activeEvent?.kind).toBe("golden_prompt");
    expect(tick1.state.events.pendingWarning).toBeNull();

    // Once Golden Prompt ends, next tick issues the scripted incident warning
    const gpDone = step(tick1.state, { type: "Tick", dt: seconds(5) });
    expect(gpDone.state.events.activeEvent).toBeNull();

    const warned = step(gpDone.state, { type: "Tick", dt: seconds(1) });
    expect(
      warned.events.some((e) => e.type === "EventWarningIssued" && e.kind === "incident"),
    ).toBe(true);
    expect(warned.state.tutorial.firstIncidentScripted).toBe(true);

    const spawned = step(warned.state, { type: "Tick", dt: seconds(4) });
    expect(spawned.events.some((e) => e.type === "IncidentTriggered" && e.bugType === "stub")).toBe(
      true,
    );
  });

  it("completes incident triage and both rollback and hotfix resolutions with MTTR payouts", () => {
    const base = createInitialState(4);
    const ready = {
      ...base,
      clock: { ...base.clock, elapsedSec: seconds(800) },
      product: { ...base.product, users: users(500), arr: arr(7200) },
      sprint: { ...base.sprint, shippedTicketIds: ["t-01-blue-button"] },
      stats: { ...base.stats, ticketsShipped: 6 },
    };
    const warned = step(ready, { type: "Tick", dt: seconds(1) });
    let state = step(warned.state, { type: "Tick", dt: seconds(4) }).state;

    const inc = state.events.activeEvent;
    expect(inc?.kind).toBe("incident");
    if (inc?.kind !== "incident") return;

    // Cannot choose resolution during triage
    expect(
      step(state, { type: "IncidentChooseResolution", resolution: "rollback" }).events[0],
    ).toEqual({
      type: "CommandRejected",
      commandType: "IncidentChooseResolution",
      reason: "invalid_stage",
    });

    // Tapping decoy line does not advance matchedCount and adds wrongTriageTapPenaltySec to MTTR
    const decoy = inc.logLines.find((l) => !l.isRootCause);
    expect(decoy).toBeDefined();
    if (decoy !== undefined) {
      state = step(state, { type: "IncidentTapLogLine", lineIndex: decoy.index }).state;
      const penalizedElapsed =
        state.events.activeEvent?.kind === "incident" ? state.events.activeEvent.elapsedSec : 0;
      expect(penalizedElapsed).toBe(EVENTS_TUNING.incident.wrongTriageTapPenaltySec);
      // Re-tapping an already-tapped decoy line is a no-op
      const retap = step(state, { type: "IncidentTapLogLine", lineIndex: decoy.index }).state;
      expect(
        retap.events.activeEvent?.kind === "incident" ? retap.events.activeEvent.elapsedSec : 0,
      ).toBe(penalizedElapsed);
    }
    expect(
      state.events.activeEvent?.kind === "incident" ? state.events.activeEvent.matchedCount : -1,
    ).toBe(0);

    // Tap all 3 root cause lines -> transitions to choose_resolution
    for (const line of inc.logLines.filter((l) => l.isRootCause)) {
      state = step(state, { type: "IncidentTapLogLine", lineIndex: line.index }).state;
    }
    expect(
      state.events.activeEvent?.kind === "incident" ? state.events.activeEvent.phase : "",
    ).toBe("choose_resolution");

    // Resolve via rollback -> pauses revenue, awards S-tier Lessons & XP
    const rolled = step(state, { type: "IncidentChooseResolution", resolution: "rollback" });
    expect(rolled.events.some((e) => e.type === "IncidentResolved" && e.tier === "S")).toBe(true);
    expect(rolled.state.prod.rolledBack).toHaveLength(1);
    expect(rolled.state.currencies.lessons).toBeGreaterThan(0);
    expect(rolled.state.stats.incidentsSurvived).toBe(1);

    // Also verify hotfix path across seeds (exercises both clean hotfix and hotfix-injected bug)
    let sawNewBug = false;
    for (let seed = 1; seed <= 30; seed += 1) {
      const s = { ...state, rng: createInitialState(seed).rng };
      const res = step(s, { type: "IncidentChooseResolution", resolution: "hotfix" });
      if (res.state.prod.latentBugs.length > state.prod.latentBugs.length) {
        sawNewBug = true;
        break;
      }
    }
    expect(sawNewBug).toBe(true);
  });

  it("rolls unscripted hazard incidents when eligible latent bugs exist after cooldown", () => {
    let triggered = false;
    for (let seed = 1; seed <= 25; seed += 1) {
      const base = createInitialState(seed);
      const loaded = {
        ...base,
        clock: { ...base.clock, elapsedSec: seconds(50) },
        product: { ...base.product, users: users(5000), arr: arr(50000) },
        tutorial: { ...base.tutorial, firstIncidentScripted: true },
        stats: { ...base.stats, ticketsShipped: 1, careerTicketsShipped: 1 },
        events: { ...base.events, nextGoldenPromptAtSec: seconds(9999) },
        prod: {
          ...base.prod,
          latentBugs: [
            {
              id: "lb-1",
              bugType: "hardcoded_secret" as const,
              severity: "critical" as const,
              ticketId: "t-01-blue-button",
              introducedAtSec: seconds(1),
            },
          ],
        },
      };
      const tickRes = step(loaded, { type: "Tick", dt: seconds(60) });
      if (tickRes.state.events.pendingWarning?.kind === "incident") {
        const spawned = step(tickRes.state, { type: "Tick", dt: seconds(4) });
        expect(
          spawned.events.some(
            (e) => e.type === "IncidentTriggered" && e.bugType === "hardcoded_secret",
          ),
        ).toBe(true);
        triggered = true;
        break;
      }
    }
    expect(triggered).toBe(true);
  });

  it("ticks active incident elapsedSec, expires drifting Golden Prompt, and rejects invalid event commands", () => {
    const base = createInitialState(19);
    expect(step(base, { type: "TapGoldenPrompt" }).events[0]).toEqual({
      type: "CommandRejected",
      commandType: "TapGoldenPrompt",
      reason: "not_found",
    });
    expect(step(base, { type: "IncidentTapLogLine", lineIndex: 0 }).events[0]).toEqual({
      type: "CommandRejected",
      commandType: "IncidentTapLogLine",
      reason: "invalid_state",
    });
    expect(
      step(base, { type: "IncidentChooseResolution", resolution: "rollback" }).events[0],
    ).toEqual({
      type: "CommandRejected",
      commandType: "IncidentChooseResolution",
      reason: "invalid_state",
    });

    // Spawn scripted incident, advance elapsedSec via Tick, test out-of-range tap and post-triage tap
    const ready = {
      ...base,
      clock: { ...base.clock, elapsedSec: seconds(800) },
      stats: { ...base.stats, ticketsShipped: 6 },
    };
    const warned = step(ready, { type: "Tick", dt: seconds(1) });
    const partialWarn = step(warned.state, { type: "Tick", dt: seconds(1) });
    expect(partialWarn.state.events.pendingWarning).not.toBeNull();

    let state = step(partialWarn.state, { type: "Tick", dt: seconds(3) }).state;
    state = step(state, { type: "Tick", dt: seconds(5) }).state;
    expect(
      state.events.activeEvent?.kind === "incident" ? state.events.activeEvent.elapsedSec : 0,
    ).toBe(5);
    expect(step(state, { type: "IncidentTapLogLine", lineIndex: 99 }).events[0]).toEqual({
      type: "CommandRejected",
      commandType: "IncidentTapLogLine",
      reason: "not_found",
    });

    if (state.events.activeEvent?.kind === "incident") {
      for (const line of state.events.activeEvent.logLines.filter((l) => l.isRootCause)) {
        state = step(state, { type: "IncidentTapLogLine", lineIndex: line.index }).state;
      }
      expect(step(state, { type: "IncidentTapLogLine", lineIndex: 0 }).events[0]).toEqual({
        type: "CommandRejected",
        commandType: "IncidentTapLogLine",
        reason: "invalid_stage",
      });
    }

    // Cooldown prevents unscripted hazard incident from firing too soon
    const onCooldown = {
      ...base,
      clock: { ...base.clock, elapsedSec: seconds(50) },
      product: { ...base.product, users: users(5000), arr: arr(50000) },
      events: {
        ...base.events,
        nextGoldenPromptAtSec: seconds(9999),
        lastIncidentAtSec: seconds(10),
      },
      prod: {
        ...base.prod,
        latentBugs: [
          {
            id: "lb-cd",
            bugType: "hardcoded_secret" as const,
            severity: "critical" as const,
            ticketId: "t-01-blue-button",
            introducedAtSec: seconds(1),
          },
        ],
      },
    };
    expect(
      step(onCooldown, { type: "Tick", dt: seconds(10) }).state.events.pendingWarning,
    ).toBeNull();
  });
});
