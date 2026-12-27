import { describe, expect, it } from 'vitest';
import { find, index } from '../../src/lib/search.ts';

const gauges = index(
  [
    ['New York', 'West Fen Catchwater Drain', 'New York', 'E1'],
    ['Yorkshire Bridge', 'River Derwent', 'Thornhill', '4138'],
    ['Viking Recorder', 'River Ouse', 'York', 'L2'],
    ['York Foss Barrier', 'River Ouse', 'York', 'L3'],
    ['Hanford Bridge', 'River Trent', 'Hanford, Stoke-On-Trent', '4'],
    ['Barbourne', 'River Severn', 'Worcester', '2642'],
    ["King's Lynn", undefined, undefined, 'E5'],
    ['St Ives', 'River Great Ouse', 'St Ives', '3400TH']
  ],
  (fields) => fields
);
const names = (query: string) => find(gauges, query).map(([name]) => name);

describe('find', () => {
  it.each([
    ['Stoke on Trent', 'Hanford Bridge'],
    ['King’s Lynn', "King's Lynn"],
    ['kings lynn', "King's Lynn"],
    ['St. Ives', 'St Ives'],
    ['Severn Worcester', 'Barbourne'],
    ['3400th', 'St Ives']
  ])('finds %s', (query, name) => {
    expect(names(query)).toEqual([name]);
  });

  it('starts with the names that start that way, then the towns', () => {
    expect(names('York')).toEqual([
      'York Foss Barrier',
      'Yorkshire Bridge',
      'Viking Recorder',
      'New York'
    ]);
  });

  it('wants every word, and more than a letter to go on', () => {
    expect(names('York Ouse')).toEqual(['Viking Recorder', 'York Foss Barrier']);
    expect(names('York Severn')).toEqual([]);
    expect(names("y'")).toEqual([]);
  });
});
