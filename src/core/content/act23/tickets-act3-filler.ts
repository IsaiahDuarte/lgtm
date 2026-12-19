import { arr, hunkCount, users } from "../../units";
import type {
  HunkTag,
  TicketCommitPrefix,
  TicketDef,
  TicketDomainSlots,
  TicketRiskClass,
} from "../schemas";
import { PLANT_SLOTS } from "./tickets-slots-act23";

/** Template archetype dimension for composable Endless Mode filler tickets (V9). */
export interface EndlessTicketTemplateDef {
  readonly id: string;
  readonly riskClass: TicketRiskClass;
  readonly titlePattern: string;
  readonly commitPrefix: TicketCommitPrefix;
  readonly commitSubjectPattern: string;
  readonly tags: readonly HunkTag[];
  readonly hunksRequired: number;
  readonly baseUsersReward: number;
  readonly baseArrReward: number;
}

/** Product domain dimension for composable Endless Mode filler tickets (V9). */
export interface EndlessTicketDomainDef {
  readonly id: string;
  readonly label: string;
  readonly slots: TicketDomainSlots;
}

/** Four risk-classed ticket archetypes crossed with domains to produce 16+ Endless variants. */
export const ENDLESS_TICKET_TEMPLATES: readonly EndlessTicketTemplateDef[] = [
  {
    id: "tidy",
    riskClass: "boilerplate",
    titlePattern: "Tidy {{domain}} config & lint rules",
    commitPrefix: "chore",
    commitSubjectPattern: "tidy {{domain}} config and lint defaults",
    tags: ["config", "ui"],
    hunksRequired: 8,
    baseUsersReward: 220,
    baseArrReward: 3400,
  },
  {
    id: "workflow",
    riskClass: "feature",
    titlePattern: "Ship {{domain}} self-serve workflow",
    commitPrefix: "feat",
    commitSubjectPattern: "ship {{domain}} self-serve workflow",
    tags: ["ui", "api", "test"],
    hunksRequired: 11,
    baseUsersReward: 320,
    baseArrReward: 5200,
  },
  {
    id: "harden",
    riskClass: "risky",
    titlePattern: "Harden {{domain}} permissions & rate limits",
    commitPrefix: "fix",
    commitSubjectPattern: "harden {{domain}} permissions and rate limits",
    tags: ["api", "schema"],
    hunksRequired: 13,
    baseUsersReward: 440,
    baseArrReward: 7600,
  },
  {
    id: "migrate",
    riskClass: "migration",
    titlePattern: "Migrate {{domain}} storage to v3 schema",
    commitPrefix: "refactor",
    commitSubjectPattern: "migrate {{domain}} storage to v3 schema",
    tags: ["schema", "config", "test"],
    hunksRequired: 15,
    baseUsersReward: 520,
    baseArrReward: 9200,
  },
] as const;

/** Four Sprout product domains crossed with templates for varied Endless Mode queues. */
export const ENDLESS_TICKET_DOMAINS: readonly EndlessTicketDomainDef[] = [
  {
    id: "watering",
    label: "Watering Engine",
    slots: {
      ...PLANT_SLOTS,
      field: "nextWaterAt",
      route: "/api/plants/schedule",
      component: "WaterScheduler",
      fnName: "syncWaterSchedule",
    },
  },
  {
    id: "billing",
    label: "Pro Billing",
    slots: {
      entity: "subscription",
      entityType: "Subscription",
      entityPlural: "subscriptions",
      field: "tierCode",
      route: "/api/billing/plans",
      component: "PlanCheckout",
      fnName: "chargeRenewal",
    },
  },
  {
    id: "marketplace",
    label: "Seed Marketplace",
    slots: {
      entity: "listing",
      entityType: "Listing",
      entityPlural: "listings",
      field: "stockCount",
      route: "/api/market/listings",
      component: "SeedCatalog",
      fnName: "publishListing",
    },
  },
  {
    id: "telemetry",
    label: "Garden Telemetry",
    slots: {
      entity: "sensor",
      entityType: "Sensor",
      entityPlural: "sensors",
      field: "humidityPct",
      route: "/api/sensors/ingest",
      component: "MoistureChart",
      fnName: "ingestReading",
    },
  },
] as const;

const MATRIX_START_TICKET_NUMBER = 923;

/** Composes one deterministic Endless filler TicketDef from a template, domain, and ticket number. */
export function composeEndlessFillerTicket(
  template: EndlessTicketTemplateDef,
  domain: EndlessTicketDomainDef,
  ticketNumber: number,
): TicketDef {
  return {
    id: `t3-filler-endless-${template.id}-${domain.id}`,
    number: ticketNumber,
    act: 3,
    title: template.titlePattern.replace("{{domain}}", domain.label),
    commitPrefix: template.commitPrefix,
    commitSubject: template.commitSubjectPattern.replace("{{domain}}", domain.label.toLowerCase()),
    tags: template.tags,
    domainSlots: domain.slots,
    hunksRequired: hunkCount(template.hunksRequired),
    baseUsersReward: users(template.baseUsersReward),
    baseArrReward: arr(template.baseArrReward),
    previewFeatureKey: `endless_${template.id}_${domain.id}`,
    isFiller: true,
    riskClass: template.riskClass,
  };
}

/** 16 distinct Endless filler tickets (4 risk-classed templates × 4 product domains). */
export const ENDLESS_MATRIX_TICKETS: readonly TicketDef[] = ENDLESS_TICKET_TEMPLATES.flatMap(
  (template, tIdx) =>
    ENDLESS_TICKET_DOMAINS.map((domain, dIdx) =>
      composeEndlessFillerTicket(
        template,
        domain,
        MATRIX_START_TICKET_NUMBER + tIdx * ENDLESS_TICKET_DOMAINS.length + dIdx,
      ),
    ),
);

const CLASSIC_ACT3_FILLERS: readonly TicketDef[] = [
  {
    id: "t3-filler-flaky-plant-card",
    number: 921,
    act: 3,
    title: "Fix flaky test in PlantCard.test.tsx",
    commitPrefix: "fix",
    commitSubject: "stabilize flaky PlantCard thirsty-badge test",
    tags: ["test"],
    domainSlots: {
      ...PLANT_SLOTS,
      field: "lastWatered",
      route: "/api/plants/:id",
      component: "PlantCard",
      fnName: "getPlant",
    },
    hunksRequired: hunkCount(10),
    baseUsersReward: users(200),
    baseArrReward: arr(3000),
    previewFeatureKey: "filler_flaky_plant_card",
    isFiller: true,
    riskClass: "boilerplate",
  },
  {
    id: "t3-filler-swarm-bumped-deps",
    number: 922,
    act: 3,
    title: "Bump dependencies (the swarm bumped them four times)",
    commitPrefix: "chore",
    commitSubject: "dedupe dependency bumps from swarm lanes",
    tags: ["config"],
    domainSlots: {
      ...PLANT_SLOTS,
      field: "updatedAt",
      route: "/api/health",
      component: "AppShell",
      fnName: "loadConfig",
    },
    hunksRequired: hunkCount(8),
    baseUsersReward: users(150),
    baseArrReward: arr(2500),
    previewFeatureKey: "filler_swarm_deps",
    isFiller: true,
    riskClass: "boilerplate",
  },
];

const ACT3_BUG_TICKETS: readonly TicketDef[] = [
  {
    id: "t3-bug-species-todo",
    number: 971,
    act: 3,
    title: "Bug: Every plant is identified as 'TODO: identify'",
    commitPrefix: "fix",
    commitSubject: "call the real species model in the scanner",
    tags: ["api", "schema"],
    domainSlots: {
      ...PLANT_SLOTS,
      field: "species",
      route: "/api/plants/identify",
      component: "SpeciesScanner",
      fnName: "identifySpecies",
    },
    hunksRequired: hunkCount(14),
    baseUsersReward: users(400),
    baseArrReward: arr(6000),
    previewFeatureKey: "bug_species_fixed",
    isFiller: true,
    isBugTicket: true,
    riskClass: "risky",
  },
  {
    id: "t3-bug-water-does-nothing",
    number: 972,
    act: 3,
    title: "Bug: The Water button waters nothing (1-star reviews)",
    commitPrefix: "fix",
    commitSubject: "persist waterings instead of returning ok",
    tags: ["api", "ui", "test"],
    domainSlots: {
      ...PLANT_SLOTS,
      field: "lastWatered",
      route: "/api/plants/:id/water",
      component: "WaterButton",
      fnName: "waterPlant",
    },
    hunksRequired: hunkCount(14),
    baseUsersReward: users(400),
    baseArrReward: arr(6000),
    previewFeatureKey: "bug_water_fixed",
    isFiller: true,
    isBugTicket: true,
    riskClass: "risky",
  },
];

/**
 * Act 3 & Endless filler tickets (18 non-bug fillers including the 16-variant composable matrix,
 * plus 2 escaped-stub bug tickets).
 */
export const ACT3_FILLER_TICKETS: readonly TicketDef[] = [
  ...CLASSIC_ACT3_FILLERS,
  ...ENDLESS_MATRIX_TICKETS,
  ...ACT3_BUG_TICKETS,
];

/** Returns all Endless filler tickets matching a given TicketRiskClass (or the full 18-item pool). */
export function getEndlessFillerPool(riskClass?: TicketRiskClass): readonly TicketDef[] {
  const nonBug = ACT3_FILLER_TICKETS.filter((ticket) => ticket.isBugTicket !== true);
  if (riskClass === undefined) return nonBug;
  return nonBug.filter((ticket) => ticket.riskClass === riskClass);
}
