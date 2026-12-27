import type { Kind, Severity, State, Trend } from './types.ts';

const ZONE = 'Europe/London';
const dates = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: ZONE
});
const clocks = new Intl.DateTimeFormat('en-GB', {
  hour: '2-digit',
  minute: '2-digit',
  timeZone: ZONE
});
const days = new Intl.DateTimeFormat('en-GB', { weekday: 'short', timeZone: ZONE });

// the EA's record dates come without a zone, and they're UTC
const parse = (iso: string) => Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(iso) ? iso : `${iso}Z`);

export const metres = (value: number) => `${value.toFixed(2).replace(/^-0\.00$/, '0.00')} m`;
/** A river's length, which is only kept to the nearest 0.1 km */
export const distance = (km: number) => (km ? `${km} km` : 'under 100 m');
/** "the River Thames", but "the Bourne" for The Bourne */
export const the = (name: string) => `the ${name.replace(/^The /, '')}`;
export const plural = (count: number, noun: string) => `${count} ${noun}${count === 1 ? '' : 's'}`;
export const signed = (value: number) => {
  const size = metres(Math.abs(value));
  return size === metres(0) ? size : `${value > 0 ? '+' : '-'}${size}`;
};
export const millimetres = (value: number) => `${value.toFixed(1)} mm`;
export const span = (minutes = 15) => (minutes === 60 ? 'hour' : `${minutes} minutes`);
export const date = (iso: string) => dates.format(parse(iso));
export const clock = (iso: string | number) =>
  clocks.format(typeof iso === 'number' ? iso : parse(iso));
export const weekday = (time: number) => days.format(time);

export function ago(iso: string, now = Date.now()) {
  const mins = Math.round((now - parse(iso)) / 60_000);
  if (mins < 2) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 36) return `${hours} hour${hours === 1 ? '' : 's'} ago`;
  return `${Math.round(hours / 24)} days ago`;
}

/** Whether a gauge has gone quiet. Boreholes only report once or twice a day */
export const stale = ({ at, kind }: { at?: string; kind?: Kind }, now = Date.now()) =>
  !at || now - parse(at) > (kind === 'ground' ? 36 : 2) * 60 * 60_000;

/** Whether a gauge measures down to the water, so a bigger number is a lower level */
export const downwards = (unit: string) => unit === 'mBDAT';

export const datum = (unit: string) =>
  ({
    mAOD: 'above sea level (Ordnance Datum)',
    mASD: "above the gauge's own zero",
    mBDAT: 'below the borehole datum'
  })[unit] ?? "on the gauge's own scale";

export const trendLabel: Record<Trend, string> = {
  rising: 'Rising',
  falling: 'Falling',
  steady: 'Steady',
  unknown: 'No trend yet'
};

export const stateLabel: Record<State, string> = {
  high: 'Above normal',
  normal: 'Normal',
  low: 'Below normal',
  unknown: 'No normal range'
};

export const kindLabel: Record<Kind, string> = {
  river: 'River',
  tidal: 'Tidal',
  ground: 'Groundwater'
};

export const severityLabel: Record<Severity, string> = {
  1: 'Severe flood warning',
  2: 'Flood warning',
  3: 'Flood alert'
};
