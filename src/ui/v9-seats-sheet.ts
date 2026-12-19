/**
 * Seat Assignment bottom sheet / centered modal (`dialog.modal.is-sheet.seat-sheet`, Spec §8).
 * Lets the player pick a Role (`Coder`/`Reviewer` in Era 2; all 5 roles in Era 3) and an owned
 * Teraflop tier (showing tier quirk one-liner and token share), dispatching `AssignRoleSeat`.
 */
import { brandedName } from "../core/content/brand";
import type { ModelTierRole } from "../core/content/schemas";
import { AGENT_ROLES } from "../core/content/v9/agent-roles";
import type { AgentRoleId } from "../core/content/v9/index";
import { selectAgentOrgView } from "../core/selectors/v9-selectors";
import type { AgentOrgView } from "../core/selectors/v9-selectors";
import type { GameState } from "../core/state";
import { button, el, icon, writeAttr, writeText } from "./dom";
import { TIER_ICON } from "./icon-ids";
import { nextTabIndex } from "./tablist";
import {
  ALL_SEAT_ROLES,
  ERA2_SEAT_ROLES,
  formatSeatSheetTitle,
  formatSeatTokenShare,
  SEAT_ROLE_ICONS,
  SEAT_ROLE_SHORT_LABELS,
  seatTierQuirkText,
} from "./v9-seats-model";
import type { UiContext, UiView } from "./view";

export { seatTierQuirkText } from "./v9-seats-model";

export interface SeatSheetView extends UiView {
  open(seatId: string, opener?: HTMLElement | null): void;
  close(): void;
}

interface SheetDom {
  readonly dialog: HTMLDialogElement;
  readonly title: HTMLHeadingElement;
  readonly rolesGroup: HTMLDivElement;
  readonly tokenShare: HTMLSpanElement;
  readonly tiersList: HTMLUListElement;
  readonly assignBtn: HTMLButtonElement;
}

function buildSheetDom(onClose: () => void, onAssign: () => void): SheetDom {
  const dialog = el("dialog", "modal is-sheet seat-sheet");
  dialog.setAttribute("aria-labelledby", "seat-sheet-title");
  const head = el("header", "modal-head");
  const title = el("h2", "modal-title", "Lane 1 seat");
  title.id = "seat-sheet-title";
  const closeBtn = button("icon-btn");
  closeBtn.setAttribute("aria-label", "Close seat assignment");
  closeBtn.append(icon("x", "icon-sm"));
  closeBtn.addEventListener("click", onClose);
  head.append(icon("users", "icon-sm"), title, el("span", "spacer"), closeBtn);

  const roleSection = el("section", "seat-section");
  const roleLbl = el("h3", "seat-section-lbl", "Role");
  roleLbl.id = "seat-roles-lbl";
  const rolesGroup = el("div", "seat-roles");
  rolesGroup.setAttribute("role", "radiogroup");
  rolesGroup.setAttribute("aria-labelledby", "seat-roles-lbl");
  roleSection.append(roleLbl, rolesGroup);

  const tierSection = el("section", "seat-section");
  const tierHead = el("div", "seat-section-head");
  const tierLbl = el("h3", "seat-section-lbl", "Model tier");
  tierLbl.id = "seat-tiers-lbl";
  const tokenShare = el("span", "seat-tier-share num");
  tierHead.append(tierLbl, tokenShare);
  const tiersList = el("ul", "seat-tiers");
  tiersList.setAttribute("role", "radiogroup");
  tiersList.setAttribute("aria-labelledby", "seat-tiers-lbl");
  tierSection.append(tierHead, tiersList);

  const body = el("div", "modal-body");
  body.append(roleSection, tierSection);
  const foot = el("footer", "modal-foot");
  const assignBtn = button("tactile-btn tactile-approve", "Assign");
  assignBtn.addEventListener("click", onAssign);
  foot.append(assignBtn);
  dialog.append(head, body, foot);
  return { dialog, title, rolesGroup, tokenShare, tiersList, assignBtn };
}

function buildRoleButton(
  role: AgentRoleId,
  checked: boolean,
  onPick: (role: AgentRoleId) => void,
): HTMLButtonElement {
  const btn = button("tactile-btn tactile-sm seat-role-btn");
  btn.setAttribute("role", "radio");
  btn.setAttribute("aria-checked", checked ? "true" : "false");
  btn.setAttribute("aria-label", AGENT_ROLES[role].name);
  btn.tabIndex = checked ? 0 : -1;
  btn.dataset["role"] = role;
  btn.append(icon(SEAT_ROLE_ICONS[role], "icon-sm"), el("span", "", SEAT_ROLE_SHORT_LABELS[role]));
  btn.addEventListener("click", () => {
    onPick(role);
  });
  return btn;
}

function buildTierRow(
  tier: ModelTierRole,
  role: AgentRoleId,
  org: AgentOrgView,
  checked: boolean,
  onPick: (tier: ModelTierRole) => void,
): { readonly li: HTMLLIElement; readonly btn: HTMLButtonElement } {
  const li = el("li");
  li.setAttribute("role", "none");
  const btn = button("seat-tier-row");
  btn.setAttribute("role", "radio");
  btn.setAttribute("aria-checked", checked ? "true" : "false");
  btn.tabIndex = checked ? 0 : -1;
  btn.dataset["tier"] = tier;
  const info = el("span", "seat-tier-info");
  info.append(
    el("span", "seat-tier-name", brandedName(tier)),
    el("span", "seat-tier-quirk", seatTierQuirkText(role, tier, org)),
  );
  btn.append(icon(TIER_ICON[tier], "icon-sm"), info);
  btn.addEventListener("click", () => {
    onPick(tier);
  });
  li.append(btn);
  return { li, btn };
}

class SeatSheetController implements SeatSheetView {
  readonly element: HTMLDialogElement;
  private readonly dom: SheetDom;
  private lastState: GameState | null = null;
  private seatId = "seat-coder-1";
  private selectedRole: AgentRoleId = "coder";
  private selectedTier: ModelTierRole = "starter";
  private roleBtns: HTMLButtonElement[] = [];
  private tierBtns: HTMLButtonElement[] = [];
  private opener: HTMLElement | null = null;

  constructor(private readonly ctx: UiContext) {
    this.dom = buildSheetDom(
      () => {
        this.close();
      },
      () => {
        this.commit();
      },
    );
    this.element = this.dom.dialog;
    this.element.addEventListener("click", this.onBackdropClick);
    this.element.addEventListener("close", this.onCloseEvent);
    this.dom.rolesGroup.addEventListener("keydown", this.onRoleKeyDown);
    this.dom.tiersList.addEventListener("keydown", this.onTierKeyDown);
  }

  open(seatId: string, opener?: HTMLElement | null): void {
    if (this.lastState === null) return;
    const org = selectAgentOrgView(this.lastState);
    const seat = org.seats.find((item) => item.seatId === seatId) ?? org.seats[0];
    this.seatId = seat?.seatId ?? seatId;
    this.selectedRole = seat?.role ?? "coder";
    const defaultTier = org.ownedTiers[0] ?? "starter";
    this.selectedTier =
      seat?.tier !== null && seat?.tier !== undefined && org.ownedTiers.includes(seat.tier)
        ? seat.tier
        : defaultTier;
    this.renderSheet(org);
    const fallback = document.activeElement;
    this.opener = opener ?? (fallback instanceof HTMLElement ? fallback : null);
    if (!this.element.isConnected) document.body.append(this.element);
    if (!this.element.open) this.element.showModal();
    const checkedRole = this.roleBtns.find((b) => b.getAttribute("aria-checked") === "true");
    (checkedRole ?? this.dom.assignBtn).focus();
  }

  close(): void {
    if (this.element.open) this.element.close();
  }

  update(state: GameState): void {
    this.lastState = state;
  }

  destroy(): void {
    this.element.removeEventListener("click", this.onBackdropClick);
    this.element.removeEventListener("close", this.onCloseEvent);
    this.dom.rolesGroup.removeEventListener("keydown", this.onRoleKeyDown);
    this.dom.tiersList.removeEventListener("keydown", this.onTierKeyDown);
    this.close();
    this.element.remove();
  }

  private renderSheet(org: AgentOrgView): void {
    writeText(this.dom.title, formatSeatSheetTitle(this.seatId, org));
    const roles = org.isEra3OrgMap ? ALL_SEAT_ROLES : ERA2_SEAT_ROLES;
    writeAttr(this.dom.rolesGroup, "data-era", org.isEra3OrgMap ? "3" : "2");
    if (!roles.includes(this.selectedRole)) this.selectedRole = roles[0] ?? "coder";
    this.roleBtns = roles.map((role) =>
      buildRoleButton(role, role === this.selectedRole, (next) => {
        this.pickRole(next, false);
      }),
    );
    this.dom.rolesGroup.replaceChildren(...this.roleBtns);
    this.renderTiers(org);
  }

  private renderTiers(org: AgentOrgView): void {
    writeText(this.dom.tokenShare, formatSeatTokenShare(org.perSeatTokenShare));
    const tiers = org.ownedTiers.length > 0 ? org.ownedTiers : (["starter"] as const);
    if (!tiers.includes(this.selectedTier)) this.selectedTier = tiers[0] ?? "starter";
    const built = tiers.map((tier) =>
      buildTierRow(tier, this.selectedRole, org, tier === this.selectedTier, (next) => {
        this.pickTier(next, false);
      }),
    );
    this.tierBtns = built.map((item) => item.btn);
    this.dom.tiersList.replaceChildren(...built.map((item) => item.li));
  }

  private pickRole(role: AgentRoleId, focus: boolean): void {
    this.selectedRole = role;
    for (const btn of this.roleBtns) {
      const checked = btn.dataset["role"] === role;
      writeAttr(btn, "aria-checked", checked ? "true" : "false");
      writeAttr(btn, "tabindex", checked ? "0" : "-1");
      if (checked && focus) btn.focus();
    }
    if (this.lastState) this.renderTiers(selectAgentOrgView(this.lastState));
  }

  private pickTier(tier: ModelTierRole, focus: boolean): void {
    this.selectedTier = tier;
    for (const btn of this.tierBtns) {
      const checked = btn.dataset["tier"] === tier;
      writeAttr(btn, "aria-checked", checked ? "true" : "false");
      writeAttr(btn, "tabindex", checked ? "0" : "-1");
      if (checked && focus) btn.focus();
    }
  }

  private commit(): void {
    this.ctx.dispatch({
      type: "AssignRoleSeat",
      seatId: this.seatId,
      tier: this.selectedTier,
      role: this.selectedRole,
    });
    this.close();
  }

  private readonly onRoleKeyDown = (event: KeyboardEvent): void => {
    const idx = this.roleBtns.findIndex((b) => b.dataset["role"] === this.selectedRole);
    const next = nextTabIndex(idx, this.roleBtns.length, event.key, "horizontal");
    const role = next === null ? undefined : this.roleBtns[next]?.dataset["role"];
    const matched = ALL_SEAT_ROLES.find((r) => r === role);
    if (!matched) return;
    event.preventDefault();
    this.pickRole(matched, true);
  };

  private readonly onTierKeyDown = (event: KeyboardEvent): void => {
    const idx = this.tierBtns.findIndex((b) => b.dataset["tier"] === this.selectedTier);
    const next = nextTabIndex(idx, this.tierBtns.length, event.key, "vertical");
    const tier = next === null ? undefined : this.tierBtns[next]?.dataset["tier"];
    if (!tier || this.lastState === null) return;
    const matched = selectAgentOrgView(this.lastState).ownedTiers.find((t) => t === tier);
    if (!matched) return;
    event.preventDefault();
    this.pickTier(matched, true);
  };

  private readonly onBackdropClick = (event: MouseEvent): void => {
    if (event.target === this.element) this.close();
  };

  private readonly onCloseEvent = (): void => {
    if (this.opener?.isConnected) this.opener.focus();
    this.opener = null;
  };
}

/** Creates the V9 Seat Assignment Sheet (`dialog.modal.is-sheet.seat-sheet`). */
export function createSeatSheet(ctx: UiContext): SeatSheetView {
  return new SeatSheetController(ctx);
}
