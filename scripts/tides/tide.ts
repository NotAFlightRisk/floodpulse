// the EA's readings are a quarter of an hour apart, so these are all in quarters of an hour
export const DAY = 96;
const THREE_HOURS = 12;
// high tide to low, to the next high tide, and to the one after that
const [HALF, ONE, TWO] = [25, 50, 99];
// metres in three hours, as less than this never makes the biggest rises
const TUG = 0.1;

/** How much a list looks like itself that many steps on, from 1 down to -1 for upside down */
function echo(moves: number[], steps: number) {
  const pairs = moves
    .slice(steps)
    .map((later, i) => [moves[i], later])
    .filter(([now, later]) => !Number.isNaN(now + later));
  const mean = (side: number) => pairs.reduce((sum, pair) => sum + pair[side], 0) / pairs.length;
  const middle = [mean(0), mean(1)];
  const spread = (a: number, b: number) =>
    pairs.reduce((sum, pair) => sum + (pair[a] - middle[a]) * (pair[b] - middle[b]), 0);
  return spread(0, 1) / Math.sqrt(spread(0, 0) * spread(1, 1));
}

/** Whether a gauge goes up and down with the tide, from a few days of levels with NaN in the gaps */
export function tidal(levels: Float64Array) {
  const moves = Array.from(levels, (level, i) => level - (levels[i - THREE_HOURS] ?? NaN));
  const sizes = moves
    .filter((move) => !Number.isNaN(move))
    .map(Math.abs)
    .sort((a, b) => a - b);
  if (sizes.length < 3 * DAY || sizes[Math.floor(sizes.length * 0.9)] < TUG) return false;
  const [half, one, two] = [HALF, ONE, TWO].map((steps) => echo(moves, steps));
  return one > 0.4 && two > 0.4 && one - half > 0.3;
}
