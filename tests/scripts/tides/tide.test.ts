import { describe, expect, it } from 'vitest';
import { DAY, tidal } from '../../../scripts/tides/tide.ts';

const week = (level: (hour: number) => number) =>
  Float64Array.from({ length: 7 * DAY }, (_, i) => level(i / 4));
const tide = (hour: number) => Math.cos((2 * Math.PI * hour) / 12.42);

describe('tidal', () => {
  it('spots a tide, even one that only gets in at the top and has gaps', () => {
    expect(tidal(week((hour) => 2 * tide(hour)))).toBe(true);
    const top = week((hour) => Math.max(0, 3 * tide(hour) - 1.5));
    expect(tidal(top.map((level, i) => (i % 40 < 4 ? NaN : level)))).toBe(true);
  });

  it('leaves a river in flood alone, and one that barely moves', () => {
    expect(tidal(week((hour) => 3 * Math.exp(-(((hour - 60) / 12) ** 2))))).toBe(false);
    expect(tidal(week((hour) => 0.02 * tide(hour)))).toBe(false);
  });

  it("won't guess from a day or two", () => {
    expect(tidal(week((hour) => (hour < 48 ? tide(hour) : NaN)))).toBe(false);
  });
});
