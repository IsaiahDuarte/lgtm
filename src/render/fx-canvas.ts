/**
 * Pooled particle + confetti canvas overlay (`canvas.fx-canvas`, pointer-events: none, DPR ≤ 2).
 * Runs its RAF loop only while particles are live (0 idle CPU). Respects reduced motion and limits
 * screen shake strictly to `IncidentTriggered` (spec-v1.md §9, design-system.md §7).
 */
import type { DomainEvent } from "../core/events";
import type { GameState } from "../core/state";
import { el } from "./dom";
import { spawnCommitPulse, spawnConfettiBurst } from "./fx-burst";
import {
  SHAPE_RING,
  clearParticles,
  createParticlePool,
  createParticleSpawn,
  lifeFraction,
  stepParticles,
} from "./particle-pool";
import type { ParticlePhysics, ParticlePool } from "./particle-pool";
import type { RenderContext, RenderView } from "./view";

const POOL_CAPACITY = 160;
const MAX_DPR = 2;
const MAX_FRAME_DT_SEC = 0.05;
const MS_PER_SEC = 1000;
const SHAKE_DURATION_MS = 400;
const CONFETTI_ORIGIN_Y = 0.72;
const COMMIT_ORIGIN_Y = 0.52;
const RING_STROKE_PX = 2;
const PHYSICS: ParticlePhysics = { gravity: 560, dragPerSec: 0.72 };
const PALETTE_TOKENS = [
  "--accent",
  "--ok",
  "--sense",
  "--info",
  "--cur-xp",
  "--fg-strong",
] as const;

/** Optional hooks: the `.app` container for the incident shake, the dock button for click sparks. */
export interface FxCanvasOptions {
  readonly shakeTarget?: () => HTMLElement | null;
  readonly sparkAnchor?: () => Element | null;
}

/** Palette index of `--ok` (the green "+$" spark). */
const SPARK_COLOR = 1;

function readPalette(): readonly string[] {
  const styles = getComputedStyle(document.documentElement);
  const colors = PALETTE_TOKENS.map((token) => styles.getPropertyValue(token).trim()).filter(
    (value) => value !== "",
  );
  return colors.length > 0 ? colors : ["currentColor"];
}

function drawParticle(
  context: CanvasRenderingContext2D,
  pool: ParticlePool,
  index: number,
  color: string,
): void {
  const alpha = Math.max(0, Math.min(1, lifeFraction(pool, index)));
  const x = pool.x[index] ?? 0;
  const y = pool.y[index] ?? 0;
  const size = pool.size[index] ?? 0;
  context.save();
  context.globalAlpha = alpha;
  if (pool.shape[index] === SHAPE_RING) {
    const radius = size * (1.8 - alpha * 0.8);
    context.strokeStyle = color;
    context.lineWidth = RING_STROKE_PX;
    context.beginPath();
    context.arc(x, y, Math.max(1, radius), 0, Math.PI * 2);
    context.stroke();
  } else {
    context.translate(x, y);
    context.rotate(pool.rotation[index] ?? 0);
    context.fillStyle = color;
    context.fillRect(-size, -size * 0.45, size * 2, size * 0.9);
  }
  context.restore();
}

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
    for (const event of events) this.handleEvent(event);
  }

  destroy(): void {
    this.stopLoop();
    clearTimeout(this.shakeTimer);
    this.options.shakeTarget?.()?.classList.remove("is-shaking");
    window.removeEventListener("resize", this.onResize);
    clearParticles(this.pool);
    this.element.remove();
  }

  private handleEvent(event: DomainEvent): void {
    if (event.type === "IncidentTriggered") {
      this.triggerIncidentShake();
      return;
    }
    if (event.type === "HunkAccepted" && event.bountyDollars > 0) {
      this.sparkAtAnchor();
      return;
    }
    if (event.type !== "TicketShipped" && event.type !== "CommitLanded") return;
    if (!this.prepare()) return;
    if (event.type === "TicketShipped") {
      spawnConfettiBurst(
        this.pool,
        this.spawn,
        this.cssWidth * 0.5,
        this.cssHeight * CONFETTI_ORIGIN_Y,
        Math.random,
        this.palette.length,
      );
    } else {
      spawnCommitPulse(
        this.pool,
        this.spawn,
        this.cssWidth * 0.5,
        this.cssHeight * COMMIT_ORIGIN_Y,
        0,
      );
    }
    this.startLoop();
  }

  /** Syncs size + palette; false when the canvas has no area to draw into. */
  private prepare(): boolean {
    this.syncSize();
    if (this.cssWidth <= 0 || this.cssHeight <= 0) return false;
    this.palette = readPalette();
    return true;
  }

  /** A small ring + sparks from the Clicker Dock's primary button on every paid click. */
  private sparkAtAnchor(): void {
    const rect = this.options.sparkAnchor?.()?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || !this.prepare()) return;
    spawnCommitPulse(
      this.pool,
      this.spawn,
      rect.left + rect.width / 2,
      rect.top + rect.height / 2,
      SPARK_COLOR,
    );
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
