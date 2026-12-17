import { describe, expect, it } from "vitest";
import {
  CONFETTI_COUNT,
  PULSE_SPARK_COUNT,
  spawnCommitPulse,
  spawnConfettiBurst,
} from "./fx-burst";
import {
  SHAPE_CONFETTI,
  SHAPE_RING,
  createParticlePool,
  createParticleSpawn,
} from "./particle-pool";

describe("fx-burst", () => {
  it("spawns the confetti fan with valid color indices and upward velocity", () => {
    const pool = createParticlePool(64);
    const spawn = createParticleSpawn();
    let step = 0;
    const random = (): number => {
      step += 1;
      return ((step * 37) % 100) / 100;
    };
    const count = spawnConfettiBurst(pool, spawn, 120, 240, random, 5);
    expect(count).toBe(CONFETTI_COUNT);
    expect(pool.count).toBe(CONFETTI_COUNT);
    for (let i = 0; i < pool.count; i += 1) {
      expect(pool.shape[i]).toBe(SHAPE_CONFETTI);
      expect(pool.vy[i]).toBeLessThan(0);
      expect(pool.color[i]).toBeGreaterThanOrEqual(0);
      expect(pool.color[i]).toBeLessThan(5);
    }
  });

  it("spawns one expanding ring plus sparks for a commit pulse", () => {
    const pool = createParticlePool(32);
    const spawn = createParticleSpawn();
    const count = spawnCommitPulse(pool, spawn, 100, 150, 2);
    expect(count).toBe(1 + PULSE_SPARK_COUNT);
    expect(pool.shape[0]).toBe(SHAPE_RING);
    expect(pool.weight[0]).toBe(0);
    expect(pool.shape[1]).toBe(SHAPE_CONFETTI);
  });

  it("stops cleanly when the pool is full", () => {
    const pool = createParticlePool(3);
    const spawn = createParticleSpawn();
    expect(spawnCommitPulse(pool, spawn, 0, 0, 0)).toBe(3);
    expect(pool.count).toBe(3);
  });
});
