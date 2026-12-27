import { waitUntil } from 'cloudflare:workers';
import tides from '#lib/data/tidal.json';
import type { Live, RainStation, Station, Summary } from '#lib/types.js';
import { items, toAreas, toRainStation, toReadings, toStation, toWarning } from './ea.ts';
import { believable } from '#lib/rain.js';
import { summarise } from '#lib/summary.js';
import { readGauges, type Trail } from './levels.ts';
import { report } from './report.ts';
import { readJson, write } from './store.ts';

interface Catalogue {
  version: number;
  builtAt: string;
  stations: Station[];
  rain: RainStation[];
  areas: Record<string, [number, number]>;
}

// bump when what goes in the catalogue changes, so a stored one gets rebuilt
const VERSION = 4;
const DAY = 24 * 60 * 60_000;
// the EA updates every 15 minutes, so anything sooner is just asking twice
const QUIET = 5 * 60_000;
// longer than its fetches can take, so one this old must have been cut off
const STUCK = 2 * 60_000;

const tidal = new Set(tides);
const age = (iso?: string) => (iso ? Date.now() - Date.parse(iso) : Infinity);
const defined = <T>(value: T | undefined): value is T => value !== undefined;
const renamed = (reading?: { value: number; at: string }) =>
  reading && believable(reading.value) ? { mm: reading.value, at: reading.at } : undefined;

type Readings = ReturnType<typeof toReadings>;

async function buildCatalogue(latest: Readings): Promise<Catalogue> {
  const [levels, rain, areas] = await Promise.all([
    items('/id/stations?parameter=level&_view=full&_limit=10000'),
    items('/id/stations?parameter=rainfall&_limit=10000'),
    items('/id/floodAreas?_limit=10000')
  ]);
  return {
    version: VERSION,
    builtAt: new Date().toISOString(),
    stations: levels
      .map((raw) => toStation(raw, latest))
      .filter(defined)
      .map((station) => (tidal.has(station.id) ? { ...station, tidal: true } : station)),
    rain: rain.map(toRainStation).filter(defined),
    areas: toAreas(areas)
  };
}

// stations barely change, so a day-old list beats no list when the EA is down
async function catalogue(latest: Readings) {
  const known = await readJson<Catalogue>('catalogue');
  if (known?.version === VERSION && age(known.builtAt) < DAY) return known;
  try {
    const fresh = await buildCatalogue(latest);
    await write('catalogue', fresh);
    return fresh;
  } catch (err) {
    if (!known) throw err;
    await report(err);
    return known;
  }
}

async function update() {
  const summary = await readJson<Summary>('summary');
  if (age(summary?.fetchedAt) < QUIET) return;
  const [readings, floods, trail] = await Promise.all([
    items('/data/readings?latest'),
    items('/id/floods').catch((err) => report(err).then(() => undefined)),
    readJson<Trail>('trail')
  ]);
  const latest = toReadings(readings);
  const { stations, rain, areas } = await catalogue(latest);
  const read = readGauges(stations, latest, trail ?? {});
  // the last warnings we had beat none at all, and the levels shouldn't wait on them
  const warnings = floods
    ? floods
        .map((flood) => toWarning(flood, areas))
        .filter(defined)
        .sort((a, b) => a.severity - b.severity)
    : (summary?.warnings ?? []);
  const live: Live = {
    fetchedAt: new Date().toISOString(),
    gauges: read.gauges,
    rain: rain.map((station) => ({ ...station, ...renamed(latest.get(station.measure)) })),
    warnings
  };
  await Promise.all([
    write('live', live),
    write('trail', read.trail),
    write('summary', summarise(live))
  ]);
}

let running: Promise<void> | undefined;
let startedAt = 0;

/** Fetches a fresh snapshot unless one landed in the last few minutes, once at a time */
export function refresh() {
  if (running && Date.now() - startedAt < STUCK) return running;
  const started = update().finally(() => {
    if (running === started) running = undefined;
  });
  running = started;
  startedAt = Date.now();
  // others can be waiting on this, so it carries on if whoever started it leaves
  waitUntil(started.catch(() => {}));
  return started;
}
