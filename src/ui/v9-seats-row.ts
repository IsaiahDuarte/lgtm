/**
 * Era 2+ compact Seats row (`section.seats`, Spec §6) rendered inside Upgrades → Tools above
 * `.risk-stance`. Shows Coder and Reviewer seats with their assigned Teraflop tier emblem and
 * display name; tapping either button opens the Seat Assignment Sheet (§8). Hidden in Act 1.
 */
import { brandedName } from "../core/content/brand";
import type { ModelTierRole } from "../core/content/schemas";
import { selectAgentOrgView } from "../core/selectors/v9-selectors";
import type { GameState, RoleSeatState } from "../core/state";
import { button, el, icon, writeAttr, writeHidden, writeText } from "./dom";
import { TIER_ICON } from "./icon-ids";
import { openSeatSheetViaBus } from "./v9-sheet-bus";

export interface SeatsRowView {
  readonly element: HTMLElement;
  sync(state: GameState): boolean;
}

interface SeatSlotNodes {
  readonly role: "coder" | "reviewer";
  readonly roleLabel: string;
  readonly btn: HTMLButtonElement;
  readonly tierRow: HTMLSpanElement;
  readonly tierName: HTMLSpanElement;
  seatId: string;
  lastTier: ModelTierRole | null | "init";
}

function buildSeatButton(
  role: "coder" | "reviewer",
  roleLabel: string,
  defaultSeatId: string,
  onOpen: (seatId: string, opener: HTMLButtonElement) => void,
): SeatSlotNodes {
  const btn = button("tactile-btn tactile-sm seat-btn");
  btn.dataset["role"] = role;
  btn.setAttribute("aria-haspopup", "dialog");
  const tierName = el("span", "", "Unassigned");
  const tierRow = el("span", "seat-tier");
  tierRow.append(icon("users", "icon-sm"), tierName);
  btn.append(el("span", "seat-role", roleLabel), tierRow);
  const slot: SeatSlotNodes = {
    role,
    roleLabel,
    btn,
    tierRow,
    tierName,
    seatId: defaultSeatId,
    lastTier: "init",
  };
  btn.addEventListener("click", () => {
    onOpen(slot.seatId, btn);
  });
  return slot;
}

function findPrimarySeat(
  seats: readonly RoleSeatState[],
  role: "coder" | "reviewer",
): RoleSeatState | undefined {
  return seats.find((seat) => seat.enabled && seat.role === role);
}

function syncSlot(slot: SeatSlotNodes, seat: RoleSeatState | undefined): void {
  const tier = seat?.tier ?? null;
  slot.seatId = seat?.seatId ?? (slot.role === "coder" ? "seat-coder-1" : "seat-reviewer-1");
  const label = tier === null ? "Unassigned" : brandedName(tier);
  const action = tier === null ? "Tap to assign" : "Tap to swap";
  writeText(slot.tierName, label);
  writeAttr(slot.btn, "aria-label", `${slot.roleLabel} seat: ${label}. ${action}`);
  if (slot.lastTier !== tier) {
    slot.lastTier = tier;
    const glyph = tier === null ? icon("users", "icon-sm") : icon(TIER_ICON[tier], "icon-sm");
    slot.tierRow.replaceChildren(glyph, slot.tierName);
  }
}

/** Creates the Era 2+ Seats row for Upgrades → Tools (hidden at Act 1 t=0). */
export function createSeatsRow(
  onOpenSeat: (seatId: string, opener: HTMLElement | null) => void = openSeatSheetViaBus,
): SeatsRowView {
  const section = el("section", "seats");
  section.setAttribute("aria-labelledby", "seats-lbl");
  section.hidden = true;
  const heading = el("h3", "risk-stance-lbl", "Seats");
  heading.id = "seats-lbl";
  const group = el("div", "seats-group");
  const coder = buildSeatButton("coder", "Coder", "seat-coder-1", onOpenSeat);
  const reviewer = buildSeatButton("reviewer", "Reviewer", "seat-reviewer-1", onOpenSeat);
  group.append(coder.btn, reviewer.btn);
  section.append(heading, group);
  return {
    element: section,
    sync(state) {
      const org = selectAgentOrgView(state);
      writeHidden(section, !org.unlocked);
      if (!org.unlocked) return false;
      syncSlot(coder, findPrimarySeat(org.seats, "coder"));
      syncSlot(reviewer, findPrimarySeat(org.seats, "reviewer"));
      return true;
    },
  };
}
