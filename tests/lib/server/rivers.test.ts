import { describe, expect, it } from 'vitest';
import { busiest, riverBySlug, riverNames } from '../../../src/lib/server/rivers.ts';
import type { Gauge } from '../../../src/lib/types.ts';

const high = (id: string): Gauge => ({
  id,
  name: id,
  lat: 51.6,
  lon: -3,
  kind: 'river',
  measure: `${id}-level`,
  unit: 'm',
  value: 2,
  at: new Date().toISOString(),
  trend: 'steady',
  state: 'high'
});

describe('riverNames', () => {
  it('only counts gauges in the snapshot, and keeps a river with none so the map can look it up', () => {
    const { index, stops } = riverBySlug('ebwy')!;
    expect(riverNames(stops.slice(1).map(({ id }) => high(id)))[index]).toMatchObject({
      slug: 'ebwy',
      gauges: stops.length - 1
    });
    expect(riverNames([])[index]).toMatchObject({ slug: 'ebwy', gauges: 0 });
  });
});

describe('busiest', () => {
  it('leaves out the stops the snapshot has no gauge for', () => {
    const [first, , ...rest] = riverBySlug('ebwy')!.stops.map((stop) => stop.id);
    const [top] = busiest([first, ...rest].map(high), 1);
    expect(top.slug).toBe('ebwy');
    expect(top.stops.map((stop) => stop.id)).toEqual([first, ...rest]);
  });
});
