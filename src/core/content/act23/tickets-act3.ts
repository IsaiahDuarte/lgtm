import type { TicketDef } from "../schemas";
import { ACT3_EARLY_TICKETS } from "./tickets-act3-early";
import { ACT3_FILLER_TICKETS } from "./tickets-act3-filler";
import { ACT3_LATE_TICKETS } from "./tickets-act3-late";

/**
 * Complete Act 3 Sprout backlog: 20 story tickets (#41-#60, `isFiller: false`) followed by
 * generated filler and bug-ticket templates (`isFiller: true`).
 */
export const ACT3_TICKETS = [
  ...ACT3_EARLY_TICKETS,
  ...ACT3_LATE_TICKETS,
  ...ACT3_FILLER_TICKETS,
] as const satisfies readonly TicketDef[];
