import { describe, expect, it } from "vitest";
import { checkBrandText } from "../core/content/brand-guard";
import { createInitialState } from "../core/state";
import type { GameState } from "../core/state";
import { hunkCount, seconds, tokens } from "../core/units";
import { buildPromptStageModel } from "./editor-prompt-stage";
import { buildPromptFlavorContext, modelDisplayName, resolveHunkFlavor } from "./prompt-flavor";
import type { PromptFlavorContext } from "./prompt-flavor";
import { ACT1_PROMPTS, ACT2_PROMPTS, ACT3_PROMPTS } from "./prompt-flavor-acts";
import {
  DEFAULT_MODEL_POOL,
  FIRST_TICKET_PROMPT,
  MODEL_DISPLAY_NAMES,
  MODEL_POOLS,
  promptLineText,
} from "./prompt-flavor-pools";
import type { ModelBeatPool, PromptLine } from "./prompt-flavor-pools";
import {
  FLOW_PROMPTS,
  GOLDEN_PROMPTS,
  POST_CATCH_PROMPTS,
  POST_CATCH_REPLIES,
  POST_RECOVERY_PROMPTS,
  YOLO_PROMPTS,
} from "./prompt-flavor-situational";

const ALL_PROMPT_POOLS: Readonly<Record<string, readonly PromptLine[]>> = {
  ACT1_PROMPTS,
  ACT2_PROMPTS,
  ACT3_PROMPTS,
  GOLDEN_PROMPTS,
  FLOW_PROMPTS,
  POST_RECOVERY_PROMPTS,
  POST_CATCH_PROMPTS,
  YOLO_PROMPTS,
};

function fill(line: PromptLine, uncensored: boolean): string {
  return promptLineText(line, uncensored)
    .replaceAll("{file}", "SubmitButton.tsx")
    .replaceAll("{title}", "make the button blue");
}

function rendered(pool: readonly PromptLine[], uncensored = false): readonly string[] {
  return pool.map((line) => fill(line, uncensored));
}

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
    const modelIds = [
      "tab-complete",
      "quill-chat",
      "quill-agent",
      "quill-2-turbo",
      "quill-3-reasoning",
      "quill-swarm",
    ];
    for (const modelId of modelIds) {
      const pool = MODEL_POOLS[modelId];
      expect(pool).toBeDefined();
      const flavor = resolveHunkFlavor(makeCtx({ modelId }));
      expect(pool?.verbs).toContain(flavor.streamVerb);
      expect(flavor.streamVerb.endsWith("…")).toBe(true);
      expect(flavor.streamToolBeat).not.toBeNull();
      expect(pool?.verbs.length).toBeGreaterThanOrEqual(6);
      expect(pool?.replies.length).toBeGreaterThanOrEqual(7);
    }
  });

  it("switches prompt pools for Golden Prompt, post-bounce/incident, YOLO, and Acts 2-3", () => {
    const golden = resolveHunkFlavor(makeCtx({ isGoldenPrompt: true }));
    expect(golden.userPrompt).toContain("[Golden Prompt]");

    const postBounce = resolveHunkFlavor(makeCtx({ isPostBounce: true }));
    expect(rendered(POST_RECOVERY_PROMPTS)).toContain(postBounce.userPrompt);

    const yolo = resolveHunkFlavor(makeCtx({ isYoloMode: true }));
    expect(rendered(YOLO_PROMPTS)).toContain(yolo.userPrompt);

    const flow = resolveHunkFlavor(makeCtx({ isFlowState: true }));
    expect(flow.userPrompt).toContain("[Flow 3×]");

    const act2 = resolveHunkFlavor(makeCtx({ act: 2, modelId: "quill-agent" }));
    expect(rendered(ACT2_PROMPTS)).toContain(act2.userPrompt);

    const act3 = resolveHunkFlavor(makeCtx({ act: 3, modelId: "quill-swarm" }));
    expect(rendered(ACT3_PROMPTS)).toContain(act3.userPrompt);
  });

  it("keeps the iconic first-ticket prompt and deep, tagged prompt pools", () => {
    const first = resolveHunkFlavor(makeCtx({ isFirstTicketPrompt: true }));
    expect(first.userPrompt).toBe(fill(FIRST_TICKET_PROMPT, false));
    expect(ACT1_PROMPTS.length).toBeGreaterThanOrEqual(24);
    expect(ACT2_PROMPTS.length).toBeGreaterThanOrEqual(24);
    expect(ACT3_PROMPTS.length).toBeGreaterThanOrEqual(24);
    expect(GOLDEN_PROMPTS.length).toBeGreaterThanOrEqual(8);
    expect(FLOW_PROMPTS.length).toBeGreaterThanOrEqual(8);
    expect(POST_RECOVERY_PROMPTS.length).toBeGreaterThanOrEqual(12);
    expect(POST_CATCH_PROMPTS.length).toBeGreaterThanOrEqual(10);
    expect(YOLO_PROMPTS.length).toBeGreaterThanOrEqual(10);
    for (const line of rendered(GOLDEN_PROMPTS)) expect(line).toContain("[Golden Prompt]");
    for (const line of rendered(FLOW_PROMPTS)) expect(line).toContain("[Flow 3×]");
  });

  it("grawlix-masks spicy lines by default and swears only with Uncensored Chat on", () => {
    for (const [name, pool] of Object.entries(ALL_PROMPT_POOLS)) {
      const texts = new Set<string>();
      for (const line of pool) {
        const masked = promptLineText(line, false);
        expect(masked.startsWith("> "), name).toBe(true);
        expect(texts.has(masked), `${name} duplicate: ${masked}`).toBe(false);
        texts.add(masked);
        expect(masked).not.toMatch(/fuck|shit|ass\b|asshole|dumbass/i);
        if (masked.includes("*")) {
          const revealed = promptLineText(line, true);
          expect(revealed).not.toBe(masked);
          expect(revealed).not.toContain("*");
        } else {
          expect(promptLineText(line, true)).toBe(masked);
        }
      }
    }
    expect(promptLineText("> f*** it, sh*t, a**hole", false)).toBe("> f*** it, sh*t, a**hole");
    expect(promptLineText("> f*** it, sh*t, a**hole", true)).toBe("> fuck it, shit, asshole");
    const masked = resolveHunkFlavor(makeCtx({ act: 2 }));
    const uncensored = resolveHunkFlavor(makeCtx({ act: 2, uncensored: true }));
    expect(masked.userPrompt.replaceAll("*", "")).not.toMatch(/fuck|shit/i);
    expect(rendered(ACT2_PROMPTS, true)).toContain(uncensored.userPrompt);
  });

  it("throttles streamToolBeat to null under reducedMotion or high-speed burst mode", () => {
    expect(resolveHunkFlavor(makeCtx({ reducedMotion: true })).streamToolBeat).toBeNull();
    expect(resolveHunkFlavor(makeCtx({ isBurstMode: true })).streamToolBeat).toBeNull();
  });

  it("uses apologetic post-catch replies after Eagle Eye / AI Review catches", () => {
    const caught = resolveHunkFlavor(makeCtx({ isPostCatch: true }));
    expect(POST_CATCH_REPLIES.map((reply) => promptLineText(reply, false))).toContain(
      caught.aiReply,
    );
  });

  it("keeps all exported prompt, display-name, and model reply pools free of Quill, Parallax, and real AI names", () => {
    const errors: string[] = [];
    const checkLine = (label: string, line: PromptLine): void => {
      checkBrandText(label, promptLineText(line, false), errors);
      checkBrandText(`${label}.uncensored`, promptLineText(line, true), errors);
    };
    const checkBeatPool = (label: string, pool: ModelBeatPool): void => {
      pool.verbs.forEach((v, i) => {
        checkBrandText(`${label}.verbs[${String(i)}]`, v, errors);
      });
      pool.toolBeats.forEach((b, i) => {
        checkBrandText(`${label}.toolBeats[${String(i)}]`, b, errors);
      });
      pool.replies.forEach((r, i) => {
        checkLine(`${label}.replies[${String(i)}]`, r);
      });
    };
    for (const [id, displayName] of Object.entries(MODEL_DISPLAY_NAMES)) {
      checkBrandText(`MODEL_DISPLAY_NAMES.${id}`, displayName, errors);
    }
    checkLine("FIRST_TICKET_PROMPT", FIRST_TICKET_PROMPT);
    checkBeatPool("DEFAULT_MODEL_POOL", DEFAULT_MODEL_POOL);
    for (const [id, pool] of Object.entries(MODEL_POOLS)) {
      checkBeatPool(`MODEL_POOLS.${id}`, pool);
    }
    for (const [name, pool] of Object.entries({ ...ALL_PROMPT_POOLS, POST_CATCH_REPLIES })) {
      pool.forEach((line, i) => {
        checkLine(`${name}[${String(i)}]`, line);
      });
    }
    expect(errors).toEqual([]);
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
