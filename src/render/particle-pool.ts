/**
 * Fixed-capacity particle pool in structure-of-arrays form (no DOM, no per-frame allocation).
 * Spawning copies a caller-owned, reused `ParticleSpawn`; dead particles are swap-removed so the
 * live set is always the dense prefix `[0, count)`. Render-local mutable state by design
 * (engineering.md §3 "State updates": hot render paths may mutate their own objects).
 */

/** Shape drawn for a particle: a rotating confetti strip or an expanding ring. */
export type ParticleShape = 0 | 1;
export const SHAPE_CONFETTI: ParticleShape = 0;
export const SHAPE_RING: ParticleShape = 1;

export interface ParticlePool {
  readonly capacity: number;
  count: number;
  readonly x: Float32Array;
  readonly y: Float32Array;
  readonly vx: Float32Array;
  readonly vy: Float32Array;
  readonly life: Float32Array;
  readonly maxLife: Float32Array;
  readonly size: Float32Array;
  readonly rotation: Float32Array;
  readonly spin: Float32Array;
  readonly weight: Float32Array;
  readonly color: Uint8Array;
  readonly shape: Uint8Array;
}

/** Reusable spawn description (allocate once, overwrite per particle). */
export interface ParticleSpawn {
  x: number;
  y: number;
  vx: number;
  vy: number;
  lifeSec: number;
  size: number;
  rotation: number;
  spin: number;
  /** Gravity multiplier: 1 falls normally, 0 floats (rings). */
  weight: number;
  color: number;
  shape: ParticleShape;
}

export interface ParticlePhysics {
  /** Downward acceleration in px/s². */
  readonly gravity: number;
  /** Fraction of velocity kept after one second (0..1). */
  readonly dragPerSec: number;
}

/** Allocates every buffer up front; nothing grows later. */
export function createParticlePool(capacity: number): ParticlePool {
  const size = Math.max(0, Math.floor(capacity));
  return {
    capacity: size,
    count: 0,
    x: new Float32Array(size),
    y: new Float32Array(size),
    vx: new Float32Array(size),
    vy: new Float32Array(size),
    life: new Float32Array(size),
    maxLife: new Float32Array(size),
    size: new Float32Array(size),
    rotation: new Float32Array(size),
    spin: new Float32Array(size),
    weight: new Float32Array(size),
    color: new Uint8Array(size),
    shape: new Uint8Array(size),
  };
}

/** A blank spawn description to reuse across spawns. */
export function createParticleSpawn(): ParticleSpawn {
  return {
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    lifeSec: 1,
    size: 1,
    rotation: 0,
    spin: 0,
    weight: 1,
    color: 0,
    shape: SHAPE_CONFETTI,
  };
}

/** Adds one particle; returns false (and drops it) when the pool is full or life is not positive. */
export function spawnParticle(pool: ParticlePool, spawn: ParticleSpawn): boolean {
  if (pool.count >= pool.capacity || !(spawn.lifeSec > 0)) return false;
  const index = pool.count;
  pool.x[index] = spawn.x;
  pool.y[index] = spawn.y;
  pool.vx[index] = spawn.vx;
  pool.vy[index] = spawn.vy;
  pool.life[index] = spawn.lifeSec;
  pool.maxLife[index] = spawn.lifeSec;
  pool.size[index] = spawn.size;
  pool.rotation[index] = spawn.rotation;
  pool.spin[index] = spawn.spin;
  pool.weight[index] = spawn.weight;
  pool.color[index] = spawn.color;
  pool.shape[index] = spawn.shape;
  pool.count = index + 1;
  return true;
}

function moveParticle(pool: ParticlePool, from: number, to: number): void {
  pool.x[to] = pool.x[from] ?? 0;
  pool.y[to] = pool.y[from] ?? 0;
  pool.vx[to] = pool.vx[from] ?? 0;
  pool.vy[to] = pool.vy[from] ?? 0;
  pool.life[to] = pool.life[from] ?? 0;
  pool.maxLife[to] = pool.maxLife[from] ?? 0;
  pool.size[to] = pool.size[from] ?? 0;
  pool.rotation[to] = pool.rotation[from] ?? 0;
  pool.spin[to] = pool.spin[from] ?? 0;
  pool.weight[to] = pool.weight[from] ?? 0;
  pool.color[to] = pool.color[from] ?? 0;
  pool.shape[to] = pool.shape[from] ?? 0;
}

function integrate(
  pool: ParticlePool,
  index: number,
  dtSec: number,
  drag: number,
  gravity: number,
): void {
  const vx = (pool.vx[index] ?? 0) * drag;
  const vy = (pool.vy[index] ?? 0) * drag + gravity * (pool.weight[index] ?? 0) * dtSec;
  pool.vx[index] = vx;
  pool.vy[index] = vy;
  pool.x[index] = (pool.x[index] ?? 0) + vx * dtSec;
  pool.y[index] = (pool.y[index] ?? 0) + vy * dtSec;
  pool.rotation[index] = (pool.rotation[index] ?? 0) + (pool.spin[index] ?? 0) * dtSec;
}

/** Ages, moves and culls every live particle; returns how many are still alive. */
export function stepParticles(pool: ParticlePool, dtSec: number, physics: ParticlePhysics): number {
  if (!(dtSec > 0)) return pool.count;
  const drag = Math.pow(Math.min(1, Math.max(0, physics.dragPerSec)), dtSec);
  let index = 0;
  while (index < pool.count) {
    const life = (pool.life[index] ?? 0) - dtSec;
    if (life <= 0) {
      pool.count -= 1;
      moveParticle(pool, pool.count, index);
      continue;
    }
    pool.life[index] = life;
    integrate(pool, index, dtSec, drag, physics.gravity);
    index += 1;
  }
  return pool.count;
}

/** Remaining life of particle `index` as 0..1 (1 = just spawned). */
export function lifeFraction(pool: ParticlePool, index: number): number {
  const maxLife = pool.maxLife[index] ?? 0;
  return maxLife > 0 ? (pool.life[index] ?? 0) / maxLife : 0;
}

/** Kills every particle at once (reduced motion switched on, view destroyed). */
export function clearParticles(pool: ParticlePool): void {
  pool.count = 0;
}
