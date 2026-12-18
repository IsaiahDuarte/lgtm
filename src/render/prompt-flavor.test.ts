import { describe, expect, it } from "vitest";
import { createInitialState } from "../core/state";
import type { GameState } from "../core/state";
import { hunkCount, seconds, tokens } from "../core/units";
import { buildPromptStageModel } from "./editor-prompt-stage";
import { buildPromptFlavorContext, modelDisplayName, resolveHunkFlavor } from "./prompt-flavor";
import type { PromptFlavorContext } from "./prompt-flavor";

function makeCtx(patch: Partial<PromptFlavorContext> = {}): PromptFlavorContext {
  return {
    hunkId: "h-42",
    ticketTitle: "Make the button blue",
    filePath: "src/components/SubmitButton.tsx",
    modelId: "quill-chat",
    act: 1,
    isGoldenPrompt: false,
    isYoloMode: false,
    isPostBounce: false,
    isPostIncident: false,
    isPostCatch: false,
    isBurstMode: false,
    reducedMotion: false,
    ...patch,
  };
}

describe("resolveHunkFlavor: deterministic Claude-style prompt echo & agent beats", () => {
  it("is 100% deterministic for the same hunk and context", () => {
    const ctx = makeCtx();
    expect(resolveHunkFlavor(ctx)).toEqual(resolveHunkFlavor(ctx));
  });

  it("prefixes user prompts with `>` and whispers AI replies with `✦`", () => {
    const flavor = resolveHunkFlavor(makeCtx());
    expect(flavor.userPrompt.startsWith("> ")).toBe(true);
    expect(flavor.aiReply.startsWith("✦ ")).toBe(true);
  });

  it("uses model-flavored spinner verbs and tool micro-beats across all 6 models", () => {
    const expectations: readonly { readonly modelId: string; readonly verbPattern: RegExp }[] = [
      { modelId: "tab-complete", verbPattern: /^(Guessing|Autocompleting|Hallucinating)…$/ },
      { modelId: "quill-chat", verbPattern: /^(Thinking|Skimming|Drafting|Confabulating)…$/ },
      { modelId: "quill-agent", verbPattern: /^(Scanning|Refactoring|Overengineering)…$/ },
      { modelId: "quill-2-turbo", verbPattern: /^(Speedrunning|Shipping|Bypassing)…$/ },
      {
        modelId: "quill-3-reasoning",
        verbPattern: /^(Ultrathinking|Overthinking|Second-guessing)…$/,
      },
      { modelId: "quill-swarm", verbPattern: /^(Forking|Swarming|Colliding)…$/ },
    ];
    for (const entry of expectations) {
      const flavor = resolveHunkFlavor(makeCtx({ modelId: entry.modelId }));
      expect(flavor.streamVerb).toMatch(entry.verbPattern);
      expect(flavor.streamToolBeat).not.toBeNull();
    }
  });

  it("switches prompt pools for Golden Prompt, post-bounce/incident, YOLO, and Acts 2-3", () => {
    const golden = resolveHunkFlavor(makeCtx({ isGoldenPrompt: true }));
    expect(golden.userPrompt).toContain("[Golden Prompt]");

    const postBounce = resolveHunkFlavor(makeCtx({ isPostBounce: true }));
    expect(postBounce.userPrompt).toMatch(/broke prod|DO NOT delete|CLAUDE\.md|Make no mistakes/);

    const yolo = resolveHunkFlavor(makeCtx({ isYoloMode: true }));
    expect(yolo.userPrompt).toMatch(/--dangerously-skip-permissions|yes to all prompts/);

    const act3 = resolveHunkFlavor(makeCtx({ act: 3, modelId: "quill-swarm" }));
    expect(act3.userPrompt).toMatch(/as any|4 lanes|ultrathink|\/compact|Priya/);
  });

  it("throttles streamToolBeat to null under reducedMotion or high-speed burst mode", () => {
    expect(resolveHunkFlavor(makeCtx({ reducedMotion: true })).streamToolBeat).toBeNull();
    expect(resolveHunkFlavor(makeCtx({ isBurstMode: true })).streamToolBeat).toBeNull();
  });

  it("uses apologetic post-catch replies after Eagle Eye / AI Review catches", () => {
    const caught = resolveHunkFlavor(makeCtx({ isPostCatch: true }));
    expect(caught.aiReply).toMatch(/Great catch|confidence was completely misplaced/);
  });
});

describe("buildPromptFlavorContext", () => {
  it("derives golden prompt, post-incident, and burst flags from GameState", () => {
    const base = createInitialState(1);
    const activeGolden: GameState = {
      ...base,
      clock: { ...base.clock, elapsedSec: seconds(120) },
      events: {
        ...base.events,
        lastIncidentAtSec: seconds(100),
        activeEvent: {
          kind: "golden_prompt",
          id: "gp-1",
          phase: "active",
          remainingSec: seconds(8),
          durationSec: seconds(10),
          speedMultiplier: 5,
        },
      },
      flow: { ...base.flow, activeRemainingSec: seconds(5) },
    };
    const ctx = buildPromptFlavorContext(
      activeGolden,
      "h-1",
      base.sprint.activeTicketId ?? "t-01",
      "src/app.ts",
      { reducedMotion: false, isPostCatch: true },
    );
    expect(ctx.isGoldenPrompt).toBe(true);
    expect(ctx.isPostIncident).toBe(true);
    expect(ctx.isBurstMode).toBe(true);
    expect(ctx.isPostCatch).toBe(true);
  });
});

describe("buildPromptStageModel: live idle terminal prompt composer", () => {
  it("shows the iconic opening prompt on second 0, switches on low tokens, and marks commit-ready PRs", () => {
    const base = createInitialState(1);
    const secondZero = buildPromptStageModel(base);
    expect(secondZero.tone).toBe("ready");
    expect(secondZero.modelName).toBe(modelDisplayName("tab-complete"));
    expect(secondZero.costText).toBe("-2 ◆");
    expect(secondZero.counterText).toBe("Prompt 1/1");
    expect(secondZero.promptText).toBe("make the button blue. Make no mistakes.");

    const broke: GameState = {
      ...base,
      currencies: { ...base.currencies, tokens: tokens(0) },
    };
    expect(buildPromptStageModel(broke).tone).toBe("limited");

    const readyToCommit: GameState = {
      ...base,
      editor: { ...base.editor, hunksAcceptedSinceLastCommit: hunkCount(1) },
    };
    expect(buildPromptStageModel(readyToCommit).tone).toBe("commit");
  });
});
