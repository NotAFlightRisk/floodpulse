import data from '#lib/data/rivers.json';
import { stale, the } from '#lib/format.js';
import { bare } from '#lib/rivers.js';
import type { Gauge, River, RiverName } from '#lib/types.js';

interface Entry {
  slug: string;
  name: string;
  place?: string;
  length: number;
  bounds: number[];
  into?: number[];
  sea?: boolean;
  gauges: [string, number][];
}

const entries = data.rivers as Entry[];
const bySlug = new Map(entries.map((entry, i) => [entry.slug, i]));
const byGauge = new Map(entries.flatMap((entry, i) => entry.gauges.map(([id]) => [id, i])));
const names = entries.map((entry) => entry.name);
const shared = new Set(names.filter((name, i) => names.indexOf(name) !== i));

/** Where the river network's tiles live for this build, and the box they cover */
export const tiles = { url: data.tiles, bounds: data.bounds as River['bounds'] };

/** What a river flows into, or the town at its lower end if it shares its name */
const whereabouts = ({ name, into, place }: Entry) =>
  into
    ? `into ${the(entries[into[0]].name)}`
    : place && shared.has(name)
      ? `at ${place}`
      : undefined;

function river(index: number): River {
  const { slug, name, length, bounds, into, sea, gauges } = entries[index];
  const joins = into && entries[into[0]];
  return {
    index,
    slug,
    name,
    length,
    bounds: bounds as River['bounds'],
    into: joins && { slug: joins.slug, name: joins.name, km: into[1] },
    where: shared.has(name) ? whereabouts(entries[index]) : undefined,
    sea,
    stops: gauges.map(([id, km]) => ({ id, km }))
  };
}

const found = (index?: number) => (index === undefined ? undefined : river(index));

export const riverBySlug = (slug: string) => found(bySlug.get(slug));
export const riverOf = (gauge: string) => found(byGauge.get(gauge));

/** The river with only the stops the snapshot has a gauge for */
export const gauged = (river: River, gauges: Map<string, Gauge>): River => ({
  ...river,
  stops: river.stops.filter(({ id }) => gauges.has(id))
});

/** Every river, longest first, with enough to tell two Avons apart */
export function riverNames(live: Gauge[]): RiverName[] {
  const ids = new Set(live.map((gauge) => gauge.id));
  return entries.map((entry) => ({
    slug: entry.slug,
    name: entry.name,
    gauges: entry.gauges.filter(([id]) => ids.has(id)).length,
    where: whereabouts(entry)
  }));
}

/** Every river with a gauge on it, A to Z and split up by letter */
export function byLetter(live: Gauge[]) {
  const listed = riverNames(live)
    .filter((river) => river.gauges)
    .sort((a, b) => bare(a.name).localeCompare(bare(b.name)));
  return [...Map.groupBy(listed, (river) => bare(river.name)[0])];
}

/** The rivers with the most gauges above normal, then the most rising, then the longest */
export function busiest(gauges: Gauge[], count = 6) {
  const byId = new Map(gauges.map((gauge) => [gauge.id, gauge]));
  const scored = entries.map((entry, index) => {
    const live = entry.gauges.map(([id]) => byId.get(id)).filter((g) => g && !stale(g));
    return {
      index,
      high: live.filter((g) => g!.state === 'high').length,
      rising: live.filter((g) => g!.trend === 'rising' && !g!.tidal).length
    };
  });
  return scored
    .sort((a, b) => b.high - a.high || b.rising - a.rising || a.index - b.index)
    .slice(0, count)
    .map(({ index }) => gauged(river(index), byId));
}
