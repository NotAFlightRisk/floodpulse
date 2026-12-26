import { describe, expect, it } from 'vitest';
import { believable, hourly, total } from '../../src/lib/rain.ts';
import type { Point } from '../../src/lib/types.ts';

const now = Date.parse('2026-10-19T10:40:00Z');
const at = (iso: string) => Date.parse(iso) / 60_000;

describe('hourly', () => {
  it('puts a reading on the hour into the hour it closes', () => {
    const points: Point[] = [
      [at('2026-10-19T10:00:00Z'), 0.4],
      [at('2026-10-19T10:15:00Z'), 0.2],
      [at('2026-10-19T09:15:00Z'), 0.1]
    ];
    const hours = hourly(points, now, 3);
    expect(hours.map((hour) => hour.mm)).toEqual([0, 0.5, 0.2]);
    expect(hours[2].at).toBe(at('2026-10-19T10:00:00Z'));
  });

  it('leaves out readings older than the window', () => {
    expect(hourly([[at('2026-10-19T08:00:00Z'), 3]], now, 2).every((hour) => hour.mm === 0)).toBe(
      true
    );
  });
});

describe('total', () => {
  it('adds up everything newer than the cut-off', () => {
    const points: Point[] = [
      [at('2026-10-19T09:30:00Z'), 1],
      [at('2026-10-19T10:30:00Z'), 0.5]
    ];
    expect(total(points, now, 60)).toBe(0.5);
    expect(total(points, now, 120)).toBe(1.5);
  });

  it("counts a late gauge's last hour back from its newest reading", () => {
    const points: Point[] = [
      [at('2026-10-19T08:50:00Z'), 2],
      [at('2026-10-19T09:50:00Z'), 0.1]
    ];
    expect(total(points, now, 60)).toBe(0.1);
  });

  it("doesn't pass off days-old rain as the last hour", () => {
    expect(total([[at('2026-10-17T10:00:00Z'), 4]], now, 60)).toBe(0);
  });
});

describe('believable', () => {
  it("doesn't fall for 20 km of rain, or for less than none", () => {
    expect(believable(20_000_000)).toBe(false);
    expect(believable(-0.2)).toBe(false);
    expect(believable(14.8)).toBe(true);
  });
});
