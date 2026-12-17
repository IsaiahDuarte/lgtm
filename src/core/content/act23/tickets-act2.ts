import type { TicketDef } from "../schemas";
import { ACT2_EARLY_TICKETS } from "./tickets-act2-early";
import { ACT2_FILLER_TICKETS } from "./tickets-act2-filler";
import { ACT2_LATE_TICKETS } from "./tickets-act2-late";

/**
 * Complete Act 2 Bluefin backlog: 20 story tickets (#21-#40, `isFiller: false`) followed by
 * generated filler and bug-ticket templates (`isFiller: true`).
 */
export const ACT2_TICKETS = [
  ...ACT2_EARLY_TICKETS,
  ...ACT2_LATE_TICKETS,
  ...ACT2_FILLER_TICKETS,
] as const satisfies readonly TicketDef[];
