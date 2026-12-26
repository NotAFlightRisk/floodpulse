import { expect, it, vi } from 'vitest';
import { summary } from '../../../src/lib/server/data.ts';

it('answers 503 and says why when the first fetch from the EA fails', async () => {
  vi.stubGlobal('fetch', async () => new Response('', { status: 503 }));
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});

  await expect(summary()).rejects.toMatchObject({ status: 503 });
  expect(log).toHaveBeenCalled();
});
