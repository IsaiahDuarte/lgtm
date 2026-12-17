import type { TicketDomainSlots } from "./schemas";

type EntitySlots = Pick<TicketDomainSlots, "entity" | "entityType" | "entityPlural">;

/** Shared entity vocabulary for Bluefin claims-portal tickets (spread into `domainSlots`). */
export const CLAIM_SLOTS = {
  entity: "claim",
  entityType: "Claim",
  entityPlural: "claims",
} as const satisfies EntitySlots;

/** Shared entity vocabulary for per-user preference tickets (dark mode and its legal sequel). */
export const PREFERENCE_SLOTS = {
  entity: "preference",
  entityType: "UserPreference",
  entityPlural: "preferences",
} as const satisfies EntitySlots;
