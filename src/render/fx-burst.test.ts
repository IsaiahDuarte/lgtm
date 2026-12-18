import { describe, expect, it } from "vitest";
import {
  CLICK_SPARK_COUNT,
  COMMIT_SPARK_COUNT,
  CONFETTI_COUNT,
  spawnClickSparks,
  spawnCommitSparks,
  spawnConfettiBurst,
} from "./fx-burst";
import { SHAPE_CONFETTI, createParticlePool, createParticleSpawn } from "./particle-pool";

function makeRandom(): () => number {
  let step = 0;
  return () => {
    step += 1;
    return ((step * 37) % 100) / 100;
  };
}

describe("fx-burst", () => {
  it("spawns the confetti fan with valid color indices and upward velocity", () => {
    const pool = createParticlePool(64);
    const spawn = createParticleSpawn();
    const count = spawnConfettiBurst(pool, spawn, 120, 240, makeRandom(), 5);
    expect(count).toBe(CONFETTI_COUNT);
    expect(pool.count).toBe(CONFETTI_COUNT);
    for (let i = 0; i < pool.count; i += 1) {
      expect(pool.shape[i]).toBe(SHAPE_CONFETTI);
      expect(pool.vy[i]).toBeLessThan(0);
      expect(pool.color[i]).toBeGreaterThanOrEqual(0);
      expect(pool.color[i]).toBeLessThan(5);
    }
  });

  it("spawns upward click sparks spread across the button top edge with zero rings", () => {
    const pool = createParticlePool(32);
    const spawn = createParticleSpawn();
    const colors = [5, 1, 2];
    const count = spawnClickSparks(pool, spawn, 100, 150, 80, makeRandom(), colors);
    expect(count).toBe(CLICK_SPARK_COUNT);
    for (let i = 0; i < pool.count; i += 1) {
      expect(pool.shape[i]).toBe(SHAPE_CONFETTI);
      expect(pool.vy[i]).toBeLessThan(0);
      expect(pool.x[i]).toBeGreaterThanOrEqual(60);
      expect(pool.x[i]).toBeLessThanOrEqual(140);
      expect(pool.y[i]).toBe(150);
      expect(colors).toContain(pool.color[i]);
    }
  });

  it("spawns an upward commit spark burst with zero rings", () => {
    const pool = createParticlePool(32);
    const spawn = createParticleSpawn();
    const colors = [0, 1, 5];
    const count = spawnCommitSparks(pool, spawn, 100, 150, makeRandom(), colors);
    expect(count).toBe(COMMIT_SPARK_COUNT);
    for (let i = 0; i < pool.count; i += 1) {
      expect(pool.shape[i]).toBe(SHAPE_CONFETTI);
      expect(pool.vy[i]).toBeLessThan(0);
      expect(colors).toContain(pool.color[i]);
    }
  });

  it("stops cleanly when the pool is full", () => {
    const pool = createParticlePool(3);
    const spawn = createParticleSpawn();
    expect(spawnClickSparks(pool, spawn, 0, 0, 40, makeRandom(), [1])).toBe(3);
    expect(pool.count).toBe(3);
  });
});
