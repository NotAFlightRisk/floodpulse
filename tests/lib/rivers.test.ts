import { describe, expect, it } from 'vitest';
import { reading } from '../../src/lib/rivers.ts';
import type { Gauge } from '../../src/lib/types.ts';

const now = Date.parse('2026-10-19T15:00:00Z');
const gauge: Gauge = {
  id: 'X1',
  name: 'Somewhere',
  lat: 52,
  lon: -1,
  kind: 'river',
  measure: 'X1-level-stage-i-15_min-m',
  unit: 'm',
  value: 0.11,
  at: '2026-10-19T14:45:00Z',
  trend: 'steady',
  state: 'high'
};

describe('reading', () => {
  it("only gives the level and state while they're fresh", () => {
    expect(reading(gauge, now)).toBe('0.11 m, above normal');
    expect(reading({ ...gauge, at: '2026-09-21T14:45:00Z' }, now)).toBe('no recent reading');
    expect(reading({ ...gauge, value: undefined, at: undefined }, now)).toBe('no recent reading');
  });
});
