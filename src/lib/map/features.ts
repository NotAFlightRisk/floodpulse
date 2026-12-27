import { millimetres, span, stale } from '#lib/format.js';
import type { Live, State } from '#lib/types.js';

const RANK = { high: 0, low: 1, normal: 2, unknown: 3 };
// how far each gauge's rain spreads in km, and how strongly, for the cloud and its lines alike
const SPREAD = 15;
export const STRENGTH = 2;
// rain lines fill squares 0.03° (about 3km) a side, at 111km to a degree of latitude
const CELL = 0.03;
const KM = 111.32;

export const point = (lon: number, lat: number) => ({
  type: 'Point' as const,
  coordinates: [lon, lat]
});
export const collection = <T>(features: T[]) => ({ type: 'FeatureCollection' as const, features });

export const gauges = (data: Live) =>
  collection(
    data.gauges.map((g) => {
      // a gauge that's gone quiet gets drawn as one, whatever it said last
      const [state, trend] = stale(g) ? ['unknown', 'unknown'] : [g.state, g.trend];
      return {
        type: 'Feature' as const,
        geometry: point(g.lon, g.lat),
        properties: {
          id: g.id,
          kind: g.kind,
          icon: `g-${state}-${trend}`,
          rank: RANK[state as State]
        }
      };
    })
  );

export const rain = (data: Live) =>
  collection(
    data.rain
      .filter((r) => r.mm !== undefined && !stale(r))
      .map((r) => {
        // drawn as a quarter-hour's worth, so an hourly gauge doesn't look four times as wet
        const mm = (r.mm! * 15) / (r.minutes ?? 15);
        return {
          type: 'Feature' as const,
          geometry: point(r.lon, r.lat),
          properties: {
            id: r.id,
            mm,
            weight: weight(mm),
            label: `${millimetres(r.mm!)} in the last ${span(r.minutes)}`
          }
        };
      })
  );

// drizzle still shows, and a millimetre in fifteen minutes is as heavy as the cloud gets
const weight = (mm: number) => Math.min(1, mm < 0.1 ? mm * 4 : 0.4 + (mm - 0.1) / 1.5);

/** Squares wherever the cloud is thick enough to see, on the same bell curve maplibre draws */
export function showers({ features }: ReturnType<typeof rain>) {
  const thick = new Map<string, number>();
  for (const { geometry, properties } of features) {
    if (!properties.weight) continue;
    const [lon, lat] = geometry.coordinates;
    const squash = Math.cos((lat * Math.PI) / 180);
    const [reachX, reachY] = [SPREAD / KM / squash / CELL, SPREAD / KM / CELL];
    for (let y = Math.floor(lat / CELL - reachY); y <= lat / CELL + reachY; y++)
      for (let x = Math.floor(lon / CELL - reachX); x <= lon / CELL + reachX; x++) {
        const dx = ((x + 0.5) * CELL - lon) * KM * squash;
        const dy = ((y + 0.5) * CELL - lat) * KM;
        const bell = 0.4 * Math.exp((-4.5 * (dx ** 2 + dy ** 2)) / SPREAD ** 2);
        const key = `${x} ${y}`;
        thick.set(key, (thick.get(key) ?? 0) + properties.weight * STRENGTH * bell);
      }
  }
  return collection(
    [...thick]
      .filter(([, density]) => density > 0.1)
      .map(([key, density]) => {
        const [x, y] = key.split(' ').map(Number);
        const [w, s, e, n] = [x, y, x + 1, y + 1].map((i) => i * CELL);
        return {
          type: 'Feature' as const,
          geometry: {
            type: 'Polygon' as const,
            coordinates: [
              [
                [w, s],
                [e, s],
                [e, n],
                [w, n],
                [w, s]
              ]
            ]
          },
          properties: { density: Math.min(density, 1) }
        };
      })
  );
}

export const warnings = (data: Live) =>
  collection(
    data.warnings
      .filter((w) => w.lat !== undefined)
      .map((w) => ({
        type: 'Feature' as const,
        geometry: point(w.lon!, w.lat!),
        properties: { id: w.id, severity: w.severity, label: w.label }
      }))
  );
