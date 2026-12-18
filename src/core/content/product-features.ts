import type { ActNumber } from "../domain-types";
import type { TicketDef } from "./schemas";

/** Unlocked product milestone rendered in the mini Product Preview as PRs hit Prod. */
export interface ProductFeatureMilestone {
  readonly featureId: string;
  readonly label: string;
  readonly ticketNumber: number;
  readonly act: ActNumber;
}

/** Curated short display labels for story ticket previewFeatureKey milestones across Acts 1-3. */
export const PRODUCT_FEATURE_LABELS: Readonly<Record<string, string>> = {
  blue_button: "Blue Button",
  less_blue_button: "Button Polish",
  loading_spinner: "Spinner",
  typo_fixed: "Clean Copy",
  claims_table: "Claims Table",
  status_badge: "Status Badges",
  pagination: "Pagination",
  approve_flow: "1-Click Approve",
  dark_mode: "Dark Mode",
  adjuster_notes: "Notes Drawer",
  dark_mode_removed: "Light Mode Lock",
  csv_export: "CSV Export",
  email_receipts: "Email Receipts",
  sso_login: "Enterprise SSO",
  search_filters: "Search Bar",
  audit_trail: "Audit Log",
  role_permissions: "RBAC Roles",
  bulk_approve: "Bulk Actions",
  sla_dashboard: "SLA Metrics",
  q4_demo_polish: "Q4 Demo Ready",
  ai_summary_button: "AI Summary",
  sparkle_icons: "AI Sparkles",
  adoption_dashboard: "Adoption Board",
  claims_chatbot: "AI Chat",
  fraud_score: "Fraud Score",
  ci_green_badge: "Green CI Badge",
  photo_captions: "Photo AI",
  prompt_library: "Prompt Library",
  secrets_vaulted: "Secrets Vault",
  audit_passed: "SOC 2 Badge",
  ai_denial_letters: "AI Letters",
  token_budget: "Token Meter",
  payouts_inherited: "Payout Engine",
  pagerbell_alerts: "Alert Routing",
  runbook_bot: "Runbook Bot",
  ai_batch_approve: "AI Batch",
  feature_flags: "Feature Flags",
  voice_claims: "Voice Intake",
  sev1_survived: "Sev-1 Shield",
  postmortem_published: "Postmortems",
  sprout_landing_page: "Landing Page",
  plant_card: "Plant Cards",
  water_button: "Water Button",
  watering_schedule: "Care Schedule",
  branch_protection: "Protected Main",
  push_reminders: "Push Alerts",
  species_scanner: "Leaf Scanner",
  soil_sensor: "Soil Telemetry",
  live_users_graph: "Live Users",
  sunlight_score: "Light Meter",
  swarm_lanes: "Swarm Lanes",
  autoscaling: "Auto-Scale",
  launch_day_survived: "Front Page",
  community_feed: "Plant Feed",
  review_bot: "Review Bot",
  sprout_plus: "Sprout Pro",
  watering_streaks: "Care Streaks",
  theo_pr_reviewed: "Team Reviews",
  offline_mode: "Offline Mode",
  the_pr: "Sprout v1.0",
};

/** Formats a snake_case previewFeatureKey into a crisp display label. */
export function getProductFeatureLabel(featureId: string): string {
  const curated = PRODUCT_FEATURE_LABELS[featureId];
  if (curated !== undefined) return curated;
  return featureId
    .split("_")
    .filter((part) => part.length > 0)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

/** Resolves the ProductFeatureMilestone for a non-filler story ticket, or null for filler/bug tickets. */
export function resolveTicketProductFeature(ticket: TicketDef): ProductFeatureMilestone | null {
  if (ticket.isFiller) return null;
  return {
    featureId: ticket.previewFeatureKey,
    label: getProductFeatureLabel(ticket.previewFeatureKey),
    ticketNumber: ticket.number,
    act: ticket.act,
  };
}
