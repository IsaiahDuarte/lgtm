/**
 * V6 tiered particle bursts (spec §1.3), pure and node-testable like `fx-burst.ts`: the 10× crit
 * spark fan, the ONE-SHOT full-width burst, the Clean Ship Jackpot fountain, and the small quirk
 * puffs (Test Necromancer, Agent Wander). Colours are palette indexes into `fx-canvas.ts` tokens.
 */
import { CLICK_SPARK_COUNT, spawnSparkFan } from "./fx-burst";
import type { RandomSource, SparkSpec } from "./fx-burst";
import type { ParticlePool, ParticleSpawn } from "./particle-pool";

/** Palette indexes (see `PALETTE_TOKENS` in fx-canvas.ts). */
const FG_STRONG = 5;
const GOLD = 6;
const APPROVE = 7;
const XP = 4;

/** Crit = 3× the click count, faster and longer-lived, gold-weighted. */
export const CRIT_SPARK_COUNT = CLICK_SPARK_COUNT * 3;
export const WIDE_BURST_COUNT = 48;
export const JACKPOT_FOUNTAIN_COUNT = 60;
export const PUFF_COUNT = 10;
export const WANDER_PUFF_COUNT = 16;

export const CRIT_COLORS: readonly number[] = [GOLD, GOLD, APPROVE, FG_STRONG];
const JACKPOT_COLORS: readonly number[] = [GOLD, GOLD, GOLD, APPROVE, FG_STRONG];
const WIDE_COLORS: readonly number[] = [GOLD, APPROVE, FG_STRONG];
const NECRO_COLORS: readonly number[] = [XP, FG_STRONG];
const WANDER_COLORS: readonly number[] = [APPROVE, GOLD, FG_STRONG];

const CRIT_SPEC: SparkSpec = {
  count: CRIT_SPARK_COUNT,
  spreadRad: Math.PI * 0.8,
  speedMin: 155,
  speedRange: 120,
  lifeMinSec: 0.44,
  lifeRangeSec: 0.24,
  sizeMin: 2.2,
  sizeRange: 1.6,
  weight: 0.6,
};

const WIDE_SPEC: SparkSpec = {
  count: WIDE_BURST_COUNT,
  spreadRad: Math.PI * 0.9,
  speedMin: 180,
  speedRange: 200,
  lifeMinSec: 0.6,
  lifeRangeSec: 0.4,
  sizeMin: 2.6,
  sizeRange: 2,
  weight: 0.8,
};

const FOUNTAIN_SPEC: SparkSpec = {
  count: JACKPOT_FOUNTAIN_COUNT,
  spreadRad: Math.PI * 0.35,
  speedMin: 280,
  speedRange: 220,
  lifeMinSec: 0.8,
  lifeRangeSec: 0.5,
  sizeMin: 3,
  sizeRange: 2.4,
  weight: 1,
};

const PUFF_SPEC: SparkSpec = {
  count: PUFF_COUNT,
  spreadRad: Math.PI * 0.7,
  speedMin: 90,
  speedRange: 80,
  lifeMinSec: 0.4,
  lifeRangeSec: 0.2,
  sizeMin: 1.8,
  sizeRange: 1.2,
  weight: 0.5,
};

/** A burst request: pool, spawn scratch, origin and the random source. */
export interface BurstAt {
  readonly pool: ParticlePool;
  readonly spawn: ParticleSpawn;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly random: RandomSource;
}

/** 10× ENGINEER crit: a wide, gold-weighted fan from the dock key's top edge. */
export function spawnCritSparks(at: BurstAt): number {
  return spawnSparkFan(at.pool, at.spawn, at.x, at.y, at.width, at.random, CRIT_COLORS, CRIT_SPEC);
}

/** ONE-SHOT: a full-width fan from the PR card's bottom edge. */
export function spawnWideBurst(at: BurstAt): number {
  return spawnSparkFan(at.pool, at.spawn, at.x, at.y, at.width, at.random, WIDE_COLORS, WIDE_SPEC);
}

/** Clean Ship Jackpot: a tall gold fountain out of the Prod station. */
export function spawnJackpotFountain(at: BurstAt): number {
  const { pool, spawn, x, y, random } = at;
  return spawnSparkFan(pool, spawn, x, y, 0, random, JACKPOT_COLORS, FOUNTAIN_SPEC);
}

/** Small quirk puffs: Necromancer (XP tint) and a viral Agent Wander (sparkle). */
export function spawnQuirkPuff(at: BurstAt, kind: "necromancer" | "wander"): number {
  const colors = kind === "necromancer" ? NECRO_COLORS : WANDER_COLORS;
  const count = kind === "necromancer" ? PUFF_COUNT : WANDER_PUFF_COUNT;
  const spec: SparkSpec = { ...PUFF_SPEC, count };
  return spawnSparkFan(at.pool, at.spawn, at.x, at.y, at.width, at.random, colors, spec);
}
