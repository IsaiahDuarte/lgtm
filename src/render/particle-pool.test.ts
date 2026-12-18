import { describe, expect, it } from "vitest";
import {
  SHAPE_CONFETTI,
  clearParticles,
  createParticlePool,
  createParticleSpawn,
  lifeFraction,
  spawnParticle,
  stepParticles,
} from "./particle-pool";
import {
  CLICK_SPARK_COUNT,
  CONFETTI_COUNT,
  spawnClickSparks,
  spawnConfettiBurst,
} from "./fx-burst";

const STILL = { gravity: 0, dragPerSec: 1 };

describe("particle pool", () => {
  it("refuses spawns past its fixed capacity", () => {
    const pool = createParticlePool(2);
    const spawn = createParticleSpawn();
    expect(spawnParticle(pool, spawn)).toBe(true);
    expect(spawnParticle(pool, spawn)).toBe(true);
    expect(spawnParticle(pool, spawn)).toBe(false);
    expect(pool.count).toBe(2);
  });

  it("ignores particles without a positive life", () => {
    const pool = createParticlePool(1);
    const spawn = createParticleSpawn();
    spawn.lifeSec = 0;
    expect(spawnParticle(pool, spawn)).toBe(false);
  });

  it("moves particles by velocity and gravity scaled by weight", () => {
    const pool = createParticlePool(2);
    const spawn = createParticleSpawn();
    spawn.vx = 10;
    spawn.lifeSec = 5;
    spawnParticle(pool, spawn);
    spawn.weight = 0;
    spawnParticle(pool, spawn);
    stepParticles(pool, 1, { gravity: 100, dragPerSec: 1 });
    expect(pool.x[0]).toBeCloseTo(10);
    expect(pool.vy[0]).toBeCloseTo(100);
    expect(pool.vy[1]).toBeCloseTo(0);
    expect(lifeFraction(pool, 0)).toBeCloseTo(0.8);
  });

  it("swap-removes expired particles and keeps the survivors dense", () => {
    const pool = createParticlePool(3);
    const spawn = createParticleSpawn();
    for (const [life, x] of [
      [0.5, 1],
      [2, 2],
      [0.5, 3],
    ] as const) {
      spawn.lifeSec = life;
      spawn.x = x;
      spawnParticle(pool, spawn);
    }
    expect(stepParticles(pool, 1, STILL)).toBe(1);
    expect(pool.x[0]).toBeCloseTo(2);
    expect(stepParticles(pool, 1.5, STILL)).toBe(0);
  });

  it("does nothing for a non-positive frame time", () => {
    const pool = createParticlePool(1);
    spawnParticle(pool, createParticleSpawn());
    expect(stepParticles(pool, 0, STILL)).toBe(1);
    clearParticles(pool);
    expect(pool.count).toBe(0);
  });
});

describe("bursts", () => {
  function sequence(): () => number {
    let value = 0;
    return () => {
      value = (value + 0.37) % 1;
      return value;
    };
  }

  it("spawns a confetti fan that flies upward", () => {
    const pool = createParticlePool(128);
    const spawned = spawnConfettiBurst(pool, createParticleSpawn(), 100, 200, sequence(), 4);
    expect(spawned).toBe(CONFETTI_COUNT);
    for (let index = 0; index < pool.count; index += 1) {
      expect(pool.vy[index]).toBeLessThan(0);
      expect(pool.color[index]).toBeLessThan(4);
    }
  });

  it("clips a burst to the room left in the pool", () => {
    const pool = createParticlePool(10);
    expect(spawnConfettiBurst(pool, createParticleSpawn(), 0, 0, sequence(), 1)).toBe(10);
  });

  it("spawns upward click sparks with no rings", () => {
    const pool = createParticlePool(32);
    expect(spawnClickSparks(pool, createParticleSpawn(), 5, 5, 40, sequence(), [1, 5])).toBe(
      CLICK_SPARK_COUNT,
    );
    expect(pool.shape[0]).toBe(SHAPE_CONFETTI);
    expect(pool.vy[0]).toBeLessThan(0);
  });
});
