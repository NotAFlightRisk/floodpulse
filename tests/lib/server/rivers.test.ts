import { describe, expect, it } from 'vitest';
import { busiest, byLetter, riverBySlug, riverNames } from '../../../src/lib/server/rivers.ts';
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

describe('byLetter', () => {
  it('files the River Avon under A, and leaves out rivers with no gauge in the snapshot', () => {
    const slugs = ['the-bourne-bournemouth', 'avon-stour', 'axe-wookey'];
    const live = slugs.map((slug) => high(riverBySlug(slug)!.stops[0].id));
    expect(byLetter(live).map(([letter, rivers]) => [letter, rivers.map((r) => r.slug)])).toEqual([
      ['A', ['avon-stour', 'axe-wookey']],
      ['B', ['the-bourne-bournemouth']]
    ]);
  });
});

describe('where', () => {
  it('tells rivers with the same name apart, by what they flow into or their lowest town', () => {
    expect(riverBySlug('avon-stour')!.where).toBe('into the River Stour');
    expect(riverBySlug('stour-christchurch')!.where).toBe('at Christchurch');
    expect(riverBySlug('thames')!.where).toBeUndefined();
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
