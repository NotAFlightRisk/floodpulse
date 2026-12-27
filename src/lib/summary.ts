import { stale } from './format.ts';
import type { Gauge, Live, Summary } from './types.ts';

const RISERS = 8;

/** The headline numbers, rivers only, since tides and boreholes play by other rules */
export function summarise({ fetchedAt, gauges, warnings }: Live): Summary {
  const now = Date.parse(fetchedAt);
  const rivers = gauges.filter(
    (gauge) => gauge.kind === 'river' && gauge.value !== undefined && !stale(gauge, now)
  );
  // the tide comes in twice a day, so that's not news
  const flowing = rivers.filter((gauge) => !gauge.tidal);
  const rising = flowing.filter((gauge) => gauge.trend === 'rising');
  const count = (test: (gauge: Gauge) => boolean) => rivers.filter(test).length;
  return {
    fetchedAt,
    rivers: rivers.length,
    high: count((gauge) => gauge.state === 'high'),
    low: count((gauge) => gauge.state === 'low'),
    rising: rising.length,
    falling: flowing.filter((gauge) => gauge.trend === 'falling').length,
    tracked: flowing.filter((gauge) => gauge.trend !== 'unknown').length,
    warnings,
    risers: rising.sort((a, b) => b.change! - a.change!).slice(0, RISERS)
  };
}
