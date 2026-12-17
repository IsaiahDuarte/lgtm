import { arr, hunkCount, users } from "../../units";
import type { TicketDef } from "../schemas";
import { CLAIM_SLOTS } from "../tickets-slots";
import { CHAT_MESSAGE_SLOTS } from "./tickets-slots-act23";

/**
 * Act 2 generated-ticket templates that pad the backlog (`isFiller: true`), plus the bug tickets an
 * escaped `stub` turns into once the "AI-powered" features meet real claimants (spec-v1.md §2).
 */
export const ACT2_FILLER_TICKETS = [
  {
    id: "t2-filler-quarantine-e2e",
    number: 911,
    act: 2,
    title: "Quarantine the flaky chatbot e2e test (again)",
    commitPrefix: "fix",
    commitSubject: "quarantine flaky ClaimBot e2e spec",
    tags: ["test"],
    domainSlots: {
      ...CHAT_MESSAGE_SLOTS,
      field: "reply",
      route: "/api/chat",
      component: "ClaimBot",
      fnName: "askClaimBot",
    },
    hunksRequired: hunkCount(14),
    baseUsersReward: users(40),
    baseArrReward: arr(6000),
    previewFeatureKey: "filler_quarantine_e2e",
    isFiller: true,
  },
  {
    id: "t2-filler-prompt-please",
    number: 912,
    act: 2,
    title: "Tweak the system prompt (add 'please')",
    commitPrefix: "chore",
    commitSubject: "tune Bluefin Assist system prompt wording",
    tags: ["config"],
    domainSlots: {
      ...CHAT_MESSAGE_SLOTS,
      field: "systemPrompt",
      route: "/api/chat",
      component: "ClaimBot",
      fnName: "buildSystemPrompt",
    },
    hunksRequired: hunkCount(10),
    baseUsersReward: users(30),
    baseArrReward: arr(4500),
    previewFeatureKey: "filler_prompt_please",
    isFiller: true,
  },
  {
    id: "t2-bug-chatbot-free-car",
    number: 961,
    act: 2,
    title: "Bug: The chatbot promised a customer a free car",
    commitPrefix: "fix",
    commitSubject: "enforce no-promises guardrail in claims chatbot",
    tags: ["api", "test"],
    domainSlots: {
      ...CHAT_MESSAGE_SLOTS,
      field: "reply",
      route: "/api/chat",
      component: "ClaimBot",
      fnName: "moderateChatReply",
    },
    hunksRequired: hunkCount(12),
    baseUsersReward: users(60),
    baseArrReward: arr(9000),
    previewFeatureKey: "bug_free_car_fixed",
    isFiller: true,
    isBugTicket: true,
  },
  {
    id: "t2-bug-summary-goes-here",
    number: 962,
    act: 2,
    title: "Bug: Every AI Summary says 'Summary goes here'",
    commitPrefix: "fix",
    commitSubject: "call the real summarizer instead of the placeholder",
    tags: ["api", "ui"],
    domainSlots: {
      ...CLAIM_SLOTS,
      field: "aiSummary",
      route: "/api/claims/:id/summary",
      component: "AiSummaryPanel",
      fnName: "summarizeClaim",
    },
    hunksRequired: hunkCount(12),
    baseUsersReward: users(60),
    baseArrReward: arr(9000),
    previewFeatureKey: "bug_summary_fixed",
    isFiller: true,
    isBugTicket: true,
  },
] as const satisfies readonly TicketDef[];
