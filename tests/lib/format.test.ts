import { describe, expect, it } from 'vitest';
import { ago, date, metres, signed, stale, the } from '../../src/lib/format.ts';

const now = Date.parse('2026-10-19T15:00:00Z');

describe('ago', () => {
  it('reads minutes, then hours, then days', () => {
    expect(ago('2026-10-19T14:59:30Z', now)).toBe('just now');
    expect(ago('2026-10-19T14:15:00Z', now)).toBe('45 min ago');
    expect(ago('2026-10-19T14:00:00Z', now)).toBe('1 hour ago');
    expect(ago('2026-10-16T15:00:00Z', now)).toBe('3 days ago');
  });

  it("treats the EA's zoneless record dates as UTC", () => {
    expect(ago('2026-10-19T14:00:00', now)).toBe('1 hour ago');
    expect(date('2026-10-18T23:30:00')).toBe('19 Oct 2026');
  });
});

describe('stale', () => {
  it('gives up on a gauge after two hours, or one with no reading at all', () => {
    expect(stale({ at: '2026-10-19T13:30:00Z' }, now)).toBe(false);
    expect(stale({ at: '2026-10-19T12:30:00Z' }, now)).toBe(true);
    expect(stale({}, now)).toBe(true);
  });

  it('gives a borehole a day and a half', () => {
    expect(stale({ at: '2026-10-18T15:00:00Z', kind: 'ground' }, now)).toBe(false);
    expect(stale({ at: '2026-10-18T02:00:00Z', kind: 'ground' }, now)).toBe(true);
  });
});

describe('metres', () => {
  it("doesn't put a minus on nothing", () => {
    expect(metres(-0.004)).toBe('0.00 m');
    expect(metres(-0.36)).toBe('-0.36 m');
  });
});

describe('signed', () => {
  it('always shows which way it went', () => {
    expect(signed(0.123)).toBe('+0.12 m');
    expect(signed(-0.04)).toBe('-0.04 m');
    expect(signed(0)).toBe('0.00 m');
    expect(signed(-0.004)).toBe('0.00 m');
  });
});

describe('the', () => {
  it("doesn't say it twice", () => {
    expect(the('River Thames')).toBe('the River Thames');
    expect(the('The Bourne')).toBe('the Bourne');
  });
});
