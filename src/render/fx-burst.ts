/**
 * Pure burst recipes for the fx canvas: they fill a reused `ParticleSpawn` from an origin and a
 * random source, so the canvas can spawn a burst without allocating (no DOM; testable in node).
 */
import { SHAPE_CONFETTI, SHAPE_RING, spawnParticle } from "./particle-pool";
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

/** Commit pulse: one soft ring plus a few sparks. */
export const PULSE_SPARK_COUNT = 6;
const RING_LIFE_SEC = 0.55;
const RING_SIZE = 22;
const SPARK_SPEED = 70;
const SPARK_LIFE_SEC = 0.45;
const SPARK_SIZE = 2.5;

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

function fillRing(spawn: ParticleSpawn, originX: number, originY: number, color: number): void {
  spawn.x = originX;
  spawn.y = originY;
  spawn.vx = 0;
  spawn.vy = 0;
  spawn.lifeSec = RING_LIFE_SEC;
  spawn.size = RING_SIZE;
  spawn.rotation = 0;
  spawn.spin = 0;
  spawn.weight = 0;
  spawn.color = color;
  spawn.shape = SHAPE_RING;
}

/** Spawns the commit pulse (ring + evenly spaced sparks); returns how many fit in the pool. */
export function spawnCommitPulse(
  pool: ParticlePool,
  spawn: ParticleSpawn,
  originX: number,
  originY: number,
  color: number,
): number {
  fillRing(spawn, originX, originY, color);
  let spawned = spawnParticle(pool, spawn) ? 1 : 0;
  for (let index = 0; index < PULSE_SPARK_COUNT; index += 1) {
    const angle = (index / PULSE_SPARK_COUNT) * FULL_TURN;
    spawn.vx = Math.cos(angle) * SPARK_SPEED;
    spawn.vy = Math.sin(angle) * SPARK_SPEED;
    spawn.lifeSec = SPARK_LIFE_SEC;
    spawn.size = SPARK_SIZE;
    spawn.shape = SHAPE_CONFETTI;
    if (spawnParticle(pool, spawn)) spawned += 1;
  }
  return spawned;
}
