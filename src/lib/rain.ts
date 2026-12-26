import type { Point } from './types.ts';

const HOUR = 60;

/** Adds rain readings up into the hours they fell in, each reading closing its own 15 minutes */
export function hourly(points: Point[], now: number, hours = 24) {
  const end = Math.ceil(now / 60_000 / HOUR) * HOUR;
  const totals = Array.from({ length: hours }, (_, i) => ({ at: end - (hours - i) * HOUR, mm: 0 }));
  for (const [at, mm] of points) {
    const slot = hours - 1 - Math.floor((end - at) / HOUR);
    if (slot >= 0 && slot < hours) totals[slot].mm += mm;
  }
  return totals;
}

// readings turn up 20 minutes late or more, but two hours means it's gone quiet
const LATE = 120;

/** Rain over the minutes up to the newest reading, or up to now once a gauge has gone quiet */
export function total(points: Point[], now: number, minutes: number) {
  const clock = now / 60_000;
  const newest = points.at(-1)?.[0] ?? clock;
  const end = clock - newest > LATE ? clock : newest;
  return points.filter(([at]) => at > end - minutes).reduce((sum, [, mm]) => sum + mm, 0);
}

/** Whether a reading could be real, as England's wettest hour on record was 92 mm */
export const believable = (mm: number) => mm >= 0 && mm <= 100;
