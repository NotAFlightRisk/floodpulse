import { describe, expect, it } from 'vitest';
import { summarise } from '../../src/lib/summary.ts';
import type { Gauge } from '../../src/lib/types.ts';

const gauge = (id: string, extra: Partial<Gauge>): Gauge => ({
  id,
  name: id,
  lat: 52,
  lon: -1,
  kind: 'river',
  measure: `${id}-level`,
  unit: 'm',
  value: 1,
  at: '2026-10-19T14:45:00Z',
  trend: 'steady',
  state: 'normal',
  ...extra
});

describe('summarise', () => {
  it('counts rivers only, and ranks the risers by how far they went', () => {
    const summary = summarise({
      fetchedAt: '2026-10-19T15:00:00Z',
      rain: [],
      warnings: [],
      gauges: [
        gauge('slow', { trend: 'rising', change: 0.05, state: 'high' }),
        gauge('fast', { trend: 'rising', change: 0.4 }),
        gauge('sea', { kind: 'tidal', trend: 'rising', change: 1.2, state: 'high' }),
        gauge('quiet', { value: undefined, trend: 'unknown', state: 'unknown' })
      ]
    });
    expect(summary).toMatchObject({ rivers: 2, high: 1, rising: 2, tracked: 2 });
    expect(summary.risers.map((g) => g.id)).toEqual(['fast', 'slow']);
  });

  it("doesn't call a river on the move when it's only the tide", () => {
    const summary = summarise({
      fetchedAt: '2026-10-19T15:00:00Z',
      rain: [],
      warnings: [],
      gauges: [
        gauge('flood', { trend: 'rising', change: 0.3 }),
        gauge('estuary', { tidal: true, trend: 'rising', change: 4.2, state: 'high' }),
        gauge('ebbing', { tidal: true, trend: 'falling', change: -3.1 })
      ]
    });
    expect(summary).toMatchObject({ rivers: 3, high: 1, rising: 1, falling: 0, tracked: 1 });
    expect(summary.risers.map((g) => g.id)).toEqual(['flood']);
  });

  it('leaves out gauges that have gone quiet, even if they last read high', () => {
    const summary = summarise({
      fetchedAt: '2026-10-19T15:00:00Z',
      rain: [],
      warnings: [],
      gauges: [
        gauge('live', { state: 'high' }),
        gauge('gone', { at: '2026-10-15T09:00:00Z', state: 'high' })
      ]
    });
    expect(summary).toMatchObject({ rivers: 1, high: 1 });
  });
});
