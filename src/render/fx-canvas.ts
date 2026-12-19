/**
 * Pooled particle + confetti canvas overlay (`canvas.fx-canvas`, pointer-events: none, DPR ≤ 2).
 * Runs its RAF loop only while particles are live (0 idle CPU). Respects reduced motion and limits
 * screen shake strictly to `IncidentTriggered` (spec-v1.md §9, design-system.md §7).
 */
import type { DomainEvent } from "../core/events";
import type { GameState } from "../core/state";
import { el } from "./dom";
import { spawnClickSparks, spawnCommitSparks, spawnConfettiBurst } from "./fx-burst";
import { fxPlansFor } from "./fx-routing";
import type { FxOrigin, FxPlan } from "./fx-routing";
import { spawnCritSparks, spawnJackpotFountain, spawnQuirkPuff, spawnWideBurst } from "./fx-tiers";
import type { BurstAt } from "./fx-tiers";
import { drawParticle, readPalette } from "./fx-paint";
import {
  clearParticles,
  createParticlePool,
  createParticleSpawn,
  stepParticles,
} from "./particle-pool";
import type { ParticlePhysics } from "./particle-pool";
import type { RenderContext, RenderView } from "./view";

const POOL_CAPACITY = 220;
const MAX_DPR = 2;
const MAX_FRAME_DT_SEC = 0.05;
const MS_PER_SEC = 1000;
const SHAKE_DURATION_MS = 400;
const CONFETTI_ORIGIN_Y = 0.72;
const COMMIT_ORIGIN_Y = 0.52;
const SPARK_THROTTLE_MS = 85;
const ANCHOR_SPREAD_FRACTION = 0.65;
const ANCHOR_TOP_INSET_PX = 2;
const PHYSICS: ParticlePhysics = { gravity: 560, dragPerSec: 0.72 };
/** Optional hooks: the `.app` for the incident shake, the dock key for sparks, V6 burst origins. */
export interface FxCanvasOptions {
  readonly shakeTarget?: () => HTMLElement | null;
  readonly sparkAnchor?: () => Element | null;
  /** The Prod station (`conveyor`) and the PR card (`prcard`) for V6 tier bursts. */
  readonly locate?: (origin: FxOrigin) => Element | null;
}

/** Palette picks for paid LGTM sparks: crisp `--fg-strong` + `--ok` green + occasional `--sense`. */
const CLICK_SPARK_COLORS: readonly number[] = [5, 1, 5, 1, 2];
/** Palette picks for CommitLanded sparks: `--accent`, `--ok`, `--fg-strong`, `--sense`. */
const COMMIT_SPARK_COLORS: readonly number[] = [0, 1, 5, 2];

class FxCanvasController {
  readonly element = el("canvas", "fx-canvas");
  private readonly pool = createParticlePool(POOL_CAPACITY);
  private readonly spawn = createParticleSpawn();
  private readonly context2d: CanvasRenderingContext2D | null;
  private readonly onResize: () => void;
  private palette: readonly string[] = ["currentColor"];
  private cssWidth = 0;
  private cssHeight = 0;
  private dpr = 1;
  private frameId: number | null = null;
  private lastTimestamp = 0;
  private lastSparkAtMs = -Infinity;
  private shakeTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly ctx: RenderContext,
    private readonly options: FxCanvasOptions,
  ) {
    this.element.setAttribute("aria-hidden", "true");
    this.context2d = this.element.getContext("2d");
    this.onResize = () => {
      this.syncSize();
    };
    window.addEventListener("resize", this.onResize, { passive: true });
    this.syncSize();
  }

  update(_state: GameState, events: readonly DomainEvent[]): void {
    if (this.ctx.prefs().reducedMotion) {
      this.clearAll();
      return;
    }
    this.handleEvents(events);
  }

  destroy(): void {
    this.stopLoop();
    clearTimeout(this.shakeTimer);
    this.options.shakeTarget?.()?.classList.remove("is-shaking");
    window.removeEventListener("resize", this.onResize);
    clearParticles(this.pool);
    this.element.remove();
  }

  private handleEvents(events: readonly DomainEvent[]): void {
    for (const plan of fxPlansFor(events)) {
      if (plan.kind === "shake") this.triggerIncidentShake();
      else if (plan.kind === "click") this.sparkAtAnchor();
      else this.burst(plan);
    }
  }

  private burst(plan: FxPlan): void {
    if (!this.prepare()) return;
    const at = this.burstAt(plan.origin, plan.kind);
    if (at === null) return;
    const { pool, spawn, x, y, random } = at;
    const colors = this.palette.length;
    if (plan.kind === "ship") spawnConfettiBurst(pool, spawn, x, y, random, colors);
    if (plan.kind === "commit") spawnCommitSparks(pool, spawn, x, y, random, COMMIT_SPARK_COLORS);
    if (plan.kind === "crit") spawnCritSparks(at);
    if (plan.kind === "oneshot") spawnWideBurst(at);
    if (plan.kind === "jackpot") spawnJackpotFountain(at);
    if (plan.kind === "necromancer" || plan.kind === "wander") spawnQuirkPuff(at, plan.kind);
    this.startLoop();
  }

  /** Canvas-space origin for a burst (centre fallback; a click needs its laid-out anchor). */
  private burstAt(origin: FxOrigin, kind: FxPlan["kind"]): BurstAt | null {
    const base = { pool: this.pool, spawn: this.spawn, random: Math.random };
    const centreY = kind === "ship" ? CONFETTI_ORIGIN_Y : COMMIT_ORIGIN_Y;
    const centre = { ...base, x: this.cssWidth * 0.5, y: this.cssHeight * centreY, width: 0 };
    const target =
      origin === "anchor" ? this.options.sparkAnchor?.() : this.options.locate?.(origin);
    const rect = target?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return kind === "click" ? null : centre;
    const canvas = this.element.getBoundingClientRect();
    const y = origin === "prcard" ? rect.bottom : rect.top + ANCHOR_TOP_INSET_PX;
    const x = rect.left - canvas.left + rect.width * 0.5;
    return { ...base, x, y: y - canvas.top, width: rect.width * ANCHOR_SPREAD_FRACTION };
  }

  /** Syncs size + palette; false when the canvas has no area to draw into. */
  private prepare(): boolean {
    this.syncSize();
    if (this.cssWidth <= 0 || this.cssHeight <= 0) return false;
    this.palette = readPalette();
    return true;
  }

  /** Upward sparks from the top edge of the Clicker Dock's primary button on paid LGTM clicks. */
  private sparkAtAnchor(): void {
    const now = performance.now();
    if (now - this.lastSparkAtMs < SPARK_THROTTLE_MS || !this.prepare()) return;
    const at = this.burstAt("anchor", "click");
    if (at === null) return;
    this.lastSparkAtMs = now;
    const { pool, spawn, x, y, width, random } = at;
    spawnClickSparks(pool, spawn, x, y, width, random, CLICK_SPARK_COLORS);
    this.startLoop();
  }

  private triggerIncidentShake(): void {
    const target = this.options.shakeTarget?.();
    if (!target) return;
    target.classList.remove("is-shaking");
    // Reading layout restarts the one-shot keyframe if two incidents ever fire back to back.
    target.getBoundingClientRect();
    target.classList.add("is-shaking");
    clearTimeout(this.shakeTimer);
    this.shakeTimer = setTimeout(() => {
      target.classList.remove("is-shaking");
    }, SHAKE_DURATION_MS);
  }

  private syncSize(): void {
    const width = Math.max(0, Math.round(this.element.clientWidth || window.innerWidth));
    const height = Math.max(0, Math.round(this.element.clientHeight || window.innerHeight));
    const dpr = Math.min(MAX_DPR, Math.max(1, window.devicePixelRatio || 1));
    if (width === this.cssWidth && height === this.cssHeight && dpr === this.dpr) return;
    this.cssWidth = width;
    this.cssHeight = height;
    this.dpr = dpr;
    this.element.width = Math.round(width * dpr);
    this.element.height = Math.round(height * dpr);
  }

  private startLoop(): void {
    if (this.frameId !== null || this.pool.count === 0) return;
    this.lastTimestamp = performance.now();
    this.frameId = requestAnimationFrame((now) => {
      this.tick(now);
    });
  }

  private stopLoop(): void {
    if (this.frameId === null) return;
    cancelAnimationFrame(this.frameId);
    this.frameId = null;
  }

  private clearAll(): void {
    this.stopLoop();
    if (this.pool.count === 0) return;
    clearParticles(this.pool);
    this.clearCanvas();
  }

  private clearCanvas(): void {
    if (!this.context2d) return;
    this.context2d.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.context2d.clearRect(0, 0, this.cssWidth, this.cssHeight);
  }

  private tick(now: number): void {
    this.frameId = null;
    if (this.ctx.prefs().reducedMotion) {
      this.clearAll();
      return;
    }
    const dtSec = Math.min(MAX_FRAME_DT_SEC, Math.max(0, (now - this.lastTimestamp) / MS_PER_SEC));
    this.lastTimestamp = now;
    const alive = stepParticles(this.pool, dtSec, PHYSICS);
    this.clearCanvas();
    if (this.context2d) {
      for (let index = 0; index < alive; index += 1) {
        const colorIndex = this.pool.color[index] ?? 0;
        const color = this.palette[colorIndex % this.palette.length] ?? "currentColor";
        drawParticle(this.context2d, this.pool, index, color);
      }
    }
    if (alive > 0) this.startLoop();
  }
}

/** Creates the pooled DPR ≤ 2 FX overlay canvas. */
export function createFxCanvas(ctx: RenderContext, options: FxCanvasOptions = {}): RenderView {
  const controller = new FxCanvasController(ctx, options);
  return {
    element: controller.element,
    update: (state, events) => {
      controller.update(state, events);
    },
    destroy: () => {
      controller.destroy();
    },
  };
}
