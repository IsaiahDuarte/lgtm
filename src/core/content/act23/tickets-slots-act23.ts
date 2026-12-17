import type { TicketDomainSlots } from "../schemas";

type EntitySlots = Pick<TicketDomainSlots, "entity" | "entityType" | "entityPlural">;

/** Shared entity vocabulary for Sprout plant tickets (spread into `domainSlots`). */
export const PLANT_SLOTS = {
  entity: "plant",
  entityType: "Plant",
  entityPlural: "plants",
} as const satisfies EntitySlots;

/** Shared entity vocabulary for Bluefin AI chat tickets (the claims chatbot and its sequels). */
export const CHAT_MESSAGE_SLOTS = {
  entity: "chatMessage",
  entityType: "ChatMessage",
  entityPlural: "chatMessages",
} as const satisfies EntitySlots;
