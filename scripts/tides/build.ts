// Lists the river gauges that the tide moves, in src/lib/data/tidal.json, from a week of readings
// usage: npm run tides (just after a full or new moon, when the tide gets furthest up the rivers)
import { writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { Readable } from 'node:stream';
import { EA, items, toReadings, toStation } from '../../src/lib/server/ea.ts';
import { DAY, tidal } from './tide.ts';

const DAYS = 7;
const QUARTER = 15 * 60_000;
// each day's readings come out the day after
const start = (Math.floor(Date.now() / QUARTER / DAY) - DAYS) * DAY;

const latest = toReadings(await items('/data/readings?latest'));
const gauges = (await items('/id/stations?parameter=level&_view=full&_limit=10000'))
  .map((raw) => toStation(raw, latest))
  .filter((station) => station?.kind === 'river')
  .map((station) => ({ ...station!, levels: new Float64Array(DAYS * DAY).fill(NaN) }));
const byMeasure = new Map(gauges.map(({ measure, levels }) => [measure, levels]));

for (let day = 0; day < DAYS; day++) {
  const date = new Date((start + day * DAY) * QUARTER).toISOString().slice(0, 10);
  const res = await fetch(`${EA}/archive/readings-${date}.csv`);
  if (!res.ok) throw new Error(`EA answered ${res.status} for ${date}`);
  for await (const line of createInterface({ input: Readable.fromWeb(res.body!) })) {
    const [at, uri, value] = line.split(',');
    const levels = byMeasure.get(uri.split('/').pop()!);
    if (levels) levels[Math.round(Date.parse(at) / QUARTER) - start] = parseFloat(value);
  }
  console.log(date);
}

const ids = gauges.filter(({ levels }) => tidal(levels)).map(({ id }) => id);
writeFileSync('src/lib/data/tidal.json', `${JSON.stringify(ids.sort())}\n`);
console.log(`${ids.length} of ${gauges.length} river gauges are tidal`);
