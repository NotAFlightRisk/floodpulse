import type { Point } from './types.ts';

// revalidated, as Cloudflare would let the browser keep it for hours
const fetchHistory = (measure: string, signal: AbortSignal): Promise<Point[]> =>
  fetch(`/api/history/${measure}`, { cache: 'no-cache', signal }).then((res) =>
    res.ok ? res.json() : Promise.reject(new Error(`history ${res.status}`))
  );

/** A gauge's last five days, fetched again whenever it has a new reading */
export class History {
  points = $state.raw<Point[]>();
  failed = $state(false);

  constructor(gauge: () => { measure: string; at?: string }) {
    const measure = $derived(gauge().measure);
    const at = $derived(gauge().at);

    $effect(() => {
      void measure;
      this.points = undefined;
    });

    $effect(() => {
      void at;
      const quit = new AbortController();
      this.failed = false;
      fetchHistory(measure, quit.signal)
        .then((points) => (this.points = points))
        .catch(() => !quit.signal.aborted && (this.failed = true));
      return () => quit.abort();
    });
  }
}
