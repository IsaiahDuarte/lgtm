/**
 * Pure slot-reel schedule shared by the Ship Jackpot (§1.3.4) and the Vibe Check reveal (§2.1): faces
 * cycle on a fixed decelerating cadence, then land on the result at the reveal time. Driven by
 * `setTimeout`, never RAF, so the reel costs nothing between frames.
 */

/** Gaps between face changes (ms): fast, then braking. Sums to the 1.2 s `--dur-reveal`. */
export const REEL_CADENCE_MS: readonly number[] = [60, 60, 70, 80, 100, 130, 170, 230, 300];

export interface ReelFrame<Face> {
  readonly face: Face;
  readonly atMs: number;
}

/** Total reel time before landing (1200 ms). */
export const REEL_TOTAL_MS = REEL_CADENCE_MS.reduce((sum, gap) => sum + gap, 0);

/**
 * Frames for a reel over `faces` that ends on `landing`: one frame per cadence step cycling the
 * faces from the first, then the landing face exactly at `REEL_TOTAL_MS`.
 */
export function reelFrames<Face>(
  faces: readonly Face[],
  landing: Face,
): readonly ReelFrame<Face>[] {
  const frames: ReelFrame<Face>[] = [];
  let atMs = 0;
  REEL_CADENCE_MS.forEach((gap, index) => {
    const face = faces.length > 0 ? faces[index % faces.length] : undefined;
    if (face !== undefined) frames.push({ face, atMs });
    atMs += gap;
  });
  frames.push({ face: landing, atMs });
  return frames;
}

/** Plays frames with timers; returns a cancel function. `onFace` runs for every frame in order. */
export function playReel<Face>(
  frames: readonly ReelFrame<Face>[],
  onFace: (face: Face, isLanding: boolean) => void,
): () => void {
  const timers = frames.map((frame, index) =>
    setTimeout(() => {
      onFace(frame.face, index === frames.length - 1);
    }, frame.atMs),
  );
  return () => {
    for (const timer of timers) clearTimeout(timer);
  };
}
