/**
 * Pure burst recipes for the fx canvas: they fill a reused `ParticleSpawn` from an origin and a
 * random source, so the canvas can spawn a burst without allocating (no DOM; testable in node).
 */
import { SHAPE_CONFETTI, spawnParticle } from "./particle-pool";
import type { ParticlePool, ParticleSpawn } from "./particle-pool";

/** Returns a float in [0, 1). The canvas passes Math.random; tests pass a seeded sequence. */
export type RandomSource = () => number;

/** Ship confetti: a crisp upward fan, not a screen-filling storm. */
export const CONFETTI_COUNT = 44;
const CONFETTI_SPREAD_RAD = Math.PI * 0.55;
const CONFETTI_SPEED_MIN = 260;
const CONFETTI_SPEED_RANGE = 240;
const CONFETTI_LIFE_MIN_SEC = 0.9;
const CONFETTI_LIFE_RANGE_SEC = 0.6;
const CONFETTI_SIZE_MIN = 4;
const CONFETTI_SIZE_RANGE = 3;
const CONFETTI_SPIN_RANGE = 14;
const FULL_TURN = Math.PI * 2;
const UP = -Math.PI / 2;

/** Paid LGTM click sparks: crisp upward burst from the button's top edge (zero rings). */
export const CLICK_SPARK_COUNT = 7;
const CLICK_SPREAD_RAD = Math.PI * 0.56;
const CLICK_SPEED_MIN = 115;
const CLICK_SPEED_RANGE = 90;
const CLICK_LIFE_MIN_SEC = 0.34;
const CLICK_LIFE_RANGE_SEC = 0.18;
const CLICK_SIZE_MIN = 1.9;
const CLICK_SIZE_RANGE = 1.2;
const CLICK_SPIN_RANGE = 12;
const CLICK_WEIGHT = 0.65;

/** Commit sparks: slightly taller upward burst when a commit lands. */
export const COMMIT_SPARK_COUNT = 12;
const COMMIT_SPREAD_RAD = Math.PI * 0.62;
const COMMIT_SPEED_MIN = 145;
const COMMIT_SPEED_RANGE = 100;
const COMMIT_LIFE_MIN_SEC = 0.44;
const COMMIT_LIFE_RANGE_SEC = 0.24;
const COMMIT_SIZE_MIN = 2.2;
const COMMIT_SIZE_RANGE = 1.4;
const COMMIT_WEIGHT = 0.72;

/** Shape of an upward spark fan (shared with the V6 juice tiers in `fx-tiers.ts`). */
export interface SparkSpec {
  readonly count: number;
  readonly spreadRad: number;
  readonly speedMin: number;
  readonly speedRange: number;
  readonly lifeMinSec: number;
  readonly lifeRangeSec: number;
  readonly sizeMin: number;
  readonly sizeRange: number;
  readonly weight: number;
}

const CLICK_SPARK_SPEC: SparkSpec = {
  count: CLICK_SPARK_COUNT,
  spreadRad: CLICK_SPREAD_RAD,
  speedMin: CLICK_SPEED_MIN,
  speedRange: CLICK_SPEED_RANGE,
  lifeMinSec: CLICK_LIFE_MIN_SEC,
  lifeRangeSec: CLICK_LIFE_RANGE_SEC,
  sizeMin: CLICK_SIZE_MIN,
  sizeRange: CLICK_SIZE_RANGE,
  weight: CLICK_WEIGHT,
};

const COMMIT_SPARK_SPEC: SparkSpec = {
  count: COMMIT_SPARK_COUNT,
  spreadRad: COMMIT_SPREAD_RAD,
  speedMin: COMMIT_SPEED_MIN,
  speedRange: COMMIT_SPEED_RANGE,
  lifeMinSec: COMMIT_LIFE_MIN_SEC,
  lifeRangeSec: COMMIT_LIFE_RANGE_SEC,
  sizeMin: COMMIT_SIZE_MIN,
  sizeRange: COMMIT_SIZE_RANGE,
  weight: COMMIT_WEIGHT,
};

function fillConfetti(
  spawn: ParticleSpawn,
  originX: number,
  originY: number,
  random: RandomSource,
  colorCount: number,
): void {
  const angle = UP + (random() - 0.5) * CONFETTI_SPREAD_RAD;
  const speed = CONFETTI_SPEED_MIN + random() * CONFETTI_SPEED_RANGE;
  spawn.x = originX;
  spawn.y = originY;
  spawn.vx = Math.cos(angle) * speed;
  spawn.vy = Math.sin(angle) * speed;
  spawn.lifeSec = CONFETTI_LIFE_MIN_SEC + random() * CONFETTI_LIFE_RANGE_SEC;
  spawn.size = CONFETTI_SIZE_MIN + random() * CONFETTI_SIZE_RANGE;
  spawn.rotation = random() * FULL_TURN;
  spawn.spin = (random() - 0.5) * CONFETTI_SPIN_RANGE;
  spawn.weight = 1;
  spawn.color = Math.floor(random() * Math.max(1, colorCount));
  spawn.shape = SHAPE_CONFETTI;
}

/** Spawns the ship confetti fan at an origin; returns how many particles fit in the pool. */
export function spawnConfettiBurst(
  pool: ParticlePool,
  spawn: ParticleSpawn,
  originX: number,
  originY: number,
  random: RandomSource,
  colorCount: number,
): number {
  let spawned = 0;
  for (let index = 0; index < CONFETTI_COUNT; index += 1) {
    fillConfetti(spawn, originX, originY, random, colorCount);
    if (spawnParticle(pool, spawn)) spawned += 1;
  }
  return spawned;
}

function pickColor(colors: readonly number[], random: RandomSource): number {
  if (colors.length === 0) return 0;
  return colors[Math.floor(random() * colors.length) % colors.length] ?? 0;
}

function fillUpwardSpark(
  spawn: ParticleSpawn,
  originX: number,
  originY: number,
  spreadWidth: number,
  random: RandomSource,
  colors: readonly number[],
  spec: SparkSpec,
): void {
  const angle = UP + (random() - 0.5) * spec.spreadRad;
  const speed = spec.speedMin + random() * spec.speedRange;
  spawn.x = originX + (random() - 0.5) * spreadWidth;
  spawn.y = originY;
  spawn.vx = Math.cos(angle) * speed;
  spawn.vy = Math.sin(angle) * speed;
  spawn.lifeSec = spec.lifeMinSec + random() * spec.lifeRangeSec;
  spawn.size = spec.sizeMin + random() * spec.sizeRange;
  spawn.rotation = random() * FULL_TURN;
  spawn.spin = (random() - 0.5) * CLICK_SPIN_RANGE;
  spawn.weight = spec.weight;
  spawn.color = pickColor(colors, random);
  spawn.shape = SHAPE_CONFETTI;
}

/** Spawns `spec.count` upward sparks; returns how many fit in the pool. */
export function spawnSparkFan(
  pool: ParticlePool,
  spawn: ParticleSpawn,
  originX: number,
  originY: number,
  spreadWidth: number,
  random: RandomSource,
  colors: readonly number[],
  spec: SparkSpec,
): number {
  let spawned = 0;
  for (let index = 0; index < spec.count; index += 1) {
    fillUpwardSpark(spawn, originX, originY, spreadWidth, random, colors, spec);
    if (spawnParticle(pool, spawn)) spawned += 1;
  }
  return spawned;
}

/** Spawns crisp upward sparks along the top edge of the LGTM button. */
export function spawnClickSparks(
  pool: ParticlePool,
  spawn: ParticleSpawn,
  originX: number,
  originY: number,
  spreadWidth: number,
  random: RandomSource,
  colors: readonly number[],
): number {
  return spawnSparkFan(
    pool,
    spawn,
    originX,
    originY,
    spreadWidth,
    random,
    colors,
    CLICK_SPARK_SPEC,
  );
}

/** Spawns an upward spark burst when a commit lands. */
export function spawnCommitSparks(
  pool: ParticlePool,
  spawn: ParticleSpawn,
  originX: number,
  originY: number,
  random: RandomSource,
  colors: readonly number[],
): number {
  return spawnSparkFan(pool, spawn, originX, originY, 0, random, colors, COMMIT_SPARK_SPEC);
}
