/**
 * Pure mapping from the in-game clock to the desk window's sky (no DOM).
 * dayTimeSec 0 is 9:00am and one in-game day (DAY_DURATION_SEC, 360 s) spans 24 hours.
 */
import { DAY_DURATION_SEC } from "../core/state";

export type SkyPhase = "day" | "dusk" | "night";

const HOURS_PER_DAY = 24;
/** The run starts at the beginning of a workday. */
const DAY_START_HOUR = 9;
const SUNRISE_HOUR = 6;
const SUNSET_HOUR = 18;
const DUSK_END_HOUR = 20;
const DAWN_START_HOUR = 5;

/** Wall-clock hour in [0, 24) for a dayTimeSec value (wraps across days). */
export function hourOfDay(dayTimeSec: number, dayDurationSec: number = DAY_DURATION_SEC): number {
  const fraction = dayTimeSec / dayDurationSec;
  const hour = (DAY_START_HOUR + fraction * HOURS_PER_DAY) % HOURS_PER_DAY;
  return hour < 0 ? hour + HOURS_PER_DAY : hour;
}

/** Day 6am–6pm, dusk 6–8pm and 5–6am, night otherwise. */
export function skyPhaseForHour(hour: number): SkyPhase {
  if (hour >= SUNRISE_HOUR && hour < SUNSET_HOUR) return "day";
  if (hour >= SUNSET_HOUR && hour < DUSK_END_HOUR) return "dusk";
  if (hour >= DAWN_START_HOUR && hour < SUNRISE_HOUR) return "dusk";
  return "night";
}

/** Sky phase for the current in-game clock. */
export function skyPhaseForDayTime(
  dayTimeSec: number,
  dayDurationSec: number = DAY_DURATION_SEC,
): SkyPhase {
  return skyPhaseForHour(hourOfDay(dayTimeSec, dayDurationSec));
}
