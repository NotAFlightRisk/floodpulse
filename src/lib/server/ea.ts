import type { Kind, Mark, RainStation, Severity, Station, Warning } from '#lib/types.js';
import { fromGrid } from './grid.ts';

export const EA = 'https://environment.data.gov.uk/flood-monitoring';

type Raw = Record<string, unknown>;

// the API hands back a list wherever a station has had two of something
const one = <T>(value: T | T[]) => (Array.isArray(value) ? value[0] : value);
const text = (value: unknown) =>
  typeof one(value) === 'string' ? (one(value) as string) : undefined;
const num = (value: unknown) => {
  const first = one(value);
  return typeof first === 'number' && Number.isFinite(first) ? first : undefined;
};
const tail = (uri: unknown) => text(uri)?.split('/').pop() ?? '';
const list = (value: unknown) => (Array.isArray(value) ? value : value ? [value] : []) as Raw[];

export async function get<T = Raw>(path: string, timeout = 30_000): Promise<T> {
  const res = await fetch(`${EA}${path}`, {
    headers: { accept: 'application/json', 'user-agent': 'floodpulse.peng.ly' },
    signal: AbortSignal.timeout(timeout)
  });
  if (!res.ok) throw new Error(`EA answered ${res.status} for ${path}`);
  return res.json() as Promise<T>;
}

export const items = async (path: string) => (await get<{ items: Raw[] }>(path)).items;

// best first: the river itself, then the sea, then the ground, then below a weir
const QUALIFIERS: [string, Kind, string][] = [
  ['Stage', 'river', 'stageScale'],
  ['Tidal Level', 'tidal', 'stageScale'],
  ['Groundwater', 'ground', 'stageScale'],
  ['Downstream Stage', 'river', 'downstageScale']
];

// metres, bare or above a datum (so not mm or m3/s)
const METRES = /^m(AOD|ASD|ACD|BDAT)?$/;
// a handful of gauges on the coast call the sea their river
const SEAS = new Set(['Tide', 'North Sea']);

const mark = (raw: unknown): Mark | undefined => {
  const value = num((raw as Raw | undefined)?.value);
  const date = text((raw as Raw | undefined)?.dateTime);
  return value === undefined || !date ? undefined : { value, date };
};

/** A gauge's normal range and records, unless they're for its other measure */
function toScale(raw: unknown, value?: number): Partial<Station> {
  const scale = (typeof raw === 'object' ? raw : {}) as Raw;
  const low = num(scale.typicalRangeLow);
  const high = num(scale.typicalRangeHigh);
  const ranged = low !== undefined && high !== undefined && high > low;
  // rivers run low, but not by more than their whole range
  if (ranged && value !== undefined && low - value > high - low) return {};
  return {
    low: ranged ? low : undefined,
    high: ranged ? high : undefined,
    record: mark(scale.maxOnRecord),
    recent: mark(scale.highestRecent)
  };
}

// most boreholes only come with a 1 km grid square, so that'll have to do
const place = (raw: Raw) => {
  const [lat, lon] = [num(raw.lat), num(raw.long)];
  const grid = text(raw.gridReference);
  return lat !== undefined && lon !== undefined ? [lat, lon] : grid ? fromGrid(grid) : undefined;
};

export function toStation(
  raw: Raw,
  latest: ReturnType<typeof toReadings> = new Map()
): Station | undefined {
  const id = text(raw.notation);
  const [lat, lon] = place(raw) ?? [];
  if (!id || lat === undefined || lon === undefined || tail(raw.status) === 'statusClosed') return;
  const measures = list(raw.measures).filter((m) => METRES.test(text(m.unitName) ?? ''));
  const reading = (m: Raw) => latest.get(tail(m['@id']));
  const seen = (m: Raw) => Date.parse(reading(m)?.at ?? '') || 0;
  for (const [qualifier, kind, scaleKey] of QUALIFIERS) {
    // plenty list a dead measure next to the one that still gets readings
    const found = measures
      .filter((m) => text(m.qualifier) === qualifier)
      .sort((a, b) => seen(b) - seen(a));
    const [measure] = found;
    if (!measure) continue;
    const river = text(raw.riverName);
    return {
      id,
      name: text(raw.label) ?? id,
      river,
      town: text(raw.town),
      lat,
      lon,
      kind: SEAS.has(river ?? '') ? 'tidal' : kind,
      measure: tail(measure['@id']),
      unit: text(measure.unitName)!,
      rloi: text(raw.RLOIid),
      ...toScale(raw[scaleKey], found.length > 1 ? reading(measure)?.value : undefined)
    };
  }
}

export function toRainStation(raw: Raw): RainStation | undefined {
  const id = text(raw.notation);
  const lat = num(raw.lat);
  const lon = num(raw.long);
  const measure = list(raw.measures).find(
    (m) => text(m.parameter) === 'rainfall' && text(m.unitName) === 'mm'
  );
  if (!id || lat === undefined || lon === undefined || !measure) return;
  const station: RainStation = { id, lat, lon, measure: tail(measure['@id']) };
  const minutes = (num(measure.period) ?? 900) / 60;
  return minutes === 15 ? station : { ...station, minutes };
}

/** Newest reading per measure, keyed by the measure's own id */
export function toReadings(raw: Raw[]) {
  const readings = new Map<string, { value: number; at: string }>();
  for (const reading of raw) {
    const value = num(reading.value);
    const at = text(reading.dateTime);
    const measure = tail(reading.measure);
    const known = readings.get(measure);
    if (value === undefined || !at || Number.isNaN(Date.parse(at)) || !measure) continue;
    if (!known || Date.parse(at) > Date.parse(known.at)) readings.set(measure, { value, at });
  }
  return readings;
}

export function toWarning(raw: Raw, areas: Record<string, [number, number]>): Warning | undefined {
  const severity = num(raw.severityLevel);
  const id = text(raw.floodAreaID);
  const raised = text(raw.timeRaised);
  if ((severity !== 1 && severity !== 2 && severity !== 3) || !id || !raised) return;
  const area = (raw.floodArea ?? {}) as Raw;
  const [lat, lon] = areas[id] ?? [];
  return {
    id,
    severity: severity as Severity,
    label: text(raw.description) ?? id,
    area: text(raw.eaAreaName),
    county: text(area.county),
    water: text(area.riverOrSea),
    message: text(raw.message)?.trim() || undefined,
    raised,
    changed: text(raw.timeSeverityChanged),
    lat,
    lon
  };
}

export function toAreas(raw: Raw[]) {
  const areas: Record<string, [number, number]> = {};
  for (const area of raw) {
    const code = text(area.notation);
    const lat = num(area.lat);
    const lon = num(area.long);
    if (code && lat !== undefined && lon !== undefined) areas[code] = [lat, lon];
  }
  return areas;
}
