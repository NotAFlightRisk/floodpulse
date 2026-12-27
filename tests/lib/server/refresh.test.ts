import { expect, it, vi } from 'vitest';
import { refresh } from '../../../src/lib/server/refresh.ts';

it('shares a refresh, but starts a new one if the last got cut off', async () => {
  vi.useFakeTimers();
  const fetch = vi.fn(() => new Promise<Response>(() => {}));
  vi.stubGlobal('fetch', fetch);

  refresh();
  await vi.advanceTimersByTimeAsync(60_000);
  refresh();
  await vi.advanceTimersByTimeAsync(60_000);
  expect(fetch).toHaveBeenCalledTimes(2);

  refresh();
  await vi.advanceTimersByTimeAsync(0);
  expect(fetch).toHaveBeenCalledTimes(4);
});
