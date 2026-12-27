<script lang="ts">
  import 'maplibre-gl/dist/maplibre-gl.css';
  import worker from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
  import type { ExpressionSpecification } from '@maplibre/maplibre-gl-style-spec';
  import type { Feature } from 'geojson';
  import type {
    CameraOptions,
    GeoJSONSource,
    Map,
    MapGeoJSONFeature,
    Point,
    Popup
  } from 'maplibre-gl';
  import { onMount, untrack } from 'svelte';
  import { MediaQuery } from 'svelte/reactivity';
  import { goto } from '$app/navigation';
  import { millimetres, severityLabel, span, stale } from '#lib/format.js';
  import { gauge, plaque, RATIO, SEVERITIES, STATES, streaks, TRENDS } from '#lib/map/icons.js';
  import {
    FLOW_FROM,
    FLOWS,
    LAYER,
    LAYERS,
    opacity,
    ramp,
    SOURCE,
    WHOLE
  } from '#lib/map/network.js';
  import { basemap, PAINT, palette, resolve } from '#lib/map/style.js';
  import { position, reading, riverNames } from '#lib/rivers.js';
  import type { Spotlight } from '#lib/spotlight.svelte.js';
  import type { Theme } from '#lib/theme.svelte.js';
  import type { Gauge, Live, Picked, River, Shown, State } from '#lib/types.js';

  interface Props {
    live?: Live;
    picked?: Picked;
    place?: { lat?: number; lon?: number };
    river?: River;
    shown: Shown;
    theme: Theme;
    tiles: { url: string; bounds: River['bounds'] };
    spotlight: Spotlight;
  }

  let { live, picked, place, river, shown, theme, tiles, spotlight }: Props = $props();

  const ENGLAND: [number, number, number, number] = [-6.4, 49.9, 2.1, 55.85];
  const OUTLINES_FROM = 8;
  const GAUGES_FROM = 8;
  const HITS = ['warnings', 'gauges', 'rain', 'network-hit'];
  const calm = new MediaQuery('prefers-reduced-motion: reduce');
  const wide = new MediaQuery('width >= 800px');
  const RANK = { high: 0, low: 1, normal: 2, unknown: 3 };
  // how far each gauge's rain spreads in km, and how strongly, for the cloud and its lines alike
  const SPREAD = 15;
  const STRENGTH = 2;
  // rain lines fill squares 0.03° (about 3km) a side, at 111km to a degree of latitude
  const CELL = 0.03;
  const KM = 111.32;

  let container: HTMLDivElement;
  let map = $state.raw<Map>();
  let unsupported = $state(false);
  let pointed = $state<number>();
  // the built-in Map, since maplibre's has the name in here
  const outlines = new globalThis.Map<string, Promise<Feature[]>>();
  const byId = $derived(new globalThis.Map(live?.gauges.map((g) => [g.id, g])));
  const rising = $derived(
    live?.gauges.filter((g) => g.trend === 'rising' && !stale(g)).map((g) => g.id) ?? []
  );

  const point = (lon: number, lat: number) => ({ type: 'Point' as const, coordinates: [lon, lat] });
  const collection = <T,>(features: T[]) => ({ type: 'FeatureCollection' as const, features });
  const reach = (id: string) => ({ source: SOURCE, sourceLayer: LAYER, id });
  const whole = (id: number) => ({ source: WHOLE, sourceLayer: LAYER, id });
  // room for the layers strip along the bottom on a desktop
  const padding = (around: number) => ({
    top: around,
    right: around,
    left: around,
    bottom: wide.current ? around + 58 : around
  });

  const gauges = (data: Live) =>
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

  const rain = (data: Live) =>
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
  function showers({ features }: ReturnType<typeof rain>) {
    const thick = new globalThis.Map<string, number>();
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

  const warnings = (data: Live) =>
    collection(
      data.warnings
        .filter((w) => w.lat !== undefined)
        .map((w) => ({
          type: 'Feature' as const,
          geometry: point(w.lon!, w.lat!),
          properties: { id: w.id, severity: w.severity, label: w.label }
        }))
    );

  function paintIcons(target: Map) {
    const [halo, outline, ink, rainfall, ...fills] = resolve([
      'map-halo',
      'ink',
      'on-plaque',
      'rain',
      ...STATES.map((state) => `state-${state}`),
      'severe',
      'warning',
      'alert'
    ]);
    const add = (id: string, image: ImageData) =>
      target.hasImage(id)
        ? target.updateImage(id, image)
        : target.addImage(id, image, { pixelRatio: RATIO });
    // above normal gets an ink edge, so it stands out from the stone in either theme
    STATES.forEach((state, i) =>
      TRENDS.forEach((trend) =>
        add(`g-${state}-${trend}`, gauge(trend, fills[i], state === 'high' ? outline : halo))
      )
    );
    SEVERITIES.forEach((severity) =>
      add(`w-${severity}`, plaque(severity, fills[STATES.length + severity - 1], ink))
    );
    add('streaks', streaks(rainfall));
  }

  function repaint(target: Map) {
    const colours = palette();
    // maplibre types every paint property by name, which a lookup table can't promise
    const paint = (layer: string, property: string, value: unknown) =>
      target.setPaintProperty(layer, property as never, value as never);
    for (const [layer, property, token] of PAINT) paint(layer, property, colours[token]);
    const [ink, water, rainColour, rainFade, label, halo, ...rest] = resolve([
      'ink',
      'water',
      'rain',
      'rain-fade',
      'map-label',
      'map-halo',
      'state-low',
      'state-normal',
      'state-high',
      'map-river',
      'severe',
      'warning',
      'alert'
    ]);
    const [states, severities] = [rest.slice(0, 4), rest.slice(4)];
    paint('ring', 'circle-stroke-color', ink);
    paint('rain', 'circle-color', rainColour);
    paint('rain', 'circle-stroke-color', water);
    paint('rain-cloud', 'heatmap-color', [
      'interpolate',
      ['linear'],
      ['heatmap-density'],
      0,
      rainFade,
      1,
      rainColour
    ]);
    paint('streams', 'line-color', colours.river);
    paint('reaches', 'line-color', ramp(states));
    paint('reach-lit', 'line-color', ink);
    paint('river-lit', 'line-color', ink);
    for (const id of FLOWS) paint(id, 'line-color', halo);
    paint('river-names', 'text-color', label);
    paint('river-names', 'text-halo-color', halo);
    const bySeverity: ExpressionSpecification = [
      'match',
      ['get', 'severity'],
      1,
      severities[0],
      2,
      severities[1],
      severities[2]
    ];
    paint('outlines-fill', 'fill-color', bySeverity);
    paint('outlines-line', 'line-color', bySeverity);
    paintIcons(target);
  }

  function addLayers(target: Map) {
    const network = {
      type: 'vector' as const,
      // maplibre wants a whole url, and new URL() would escape the braces
      tiles: [`${location.origin}${tiles.url}`],
      bounds: tiles.bounds,
      minzoom: 4,
      maxzoom: 10
    };
    target.addSource(SOURCE, {
      ...network,
      promoteId: 'g',
      attribution: 'Contains OS data © Crown copyright and database right 2026'
    });
    target.addSource(WHOLE, { ...network, promoteId: 'r' });
    target.addSource('gauges', {
      type: 'geojson',
      data: collection([]),
      attribution: 'Environment Agency data (OGL)'
    });
    target.addSource('rain', { type: 'geojson', data: collection([]) });
    target.addSource('showers', { type: 'geojson', data: collection([]) });
    target.addSource('warnings', { type: 'geojson', data: collection([]) });
    target.addSource('outlines', { type: 'geojson', data: collection([]) });
    target.addSource('ring', { type: 'geojson', data: collection([]) });

    for (const layer of LAYERS) target.addLayer(layer, 'places');
    // under the rivers, so the rain doesn't muddy their colours
    target.addLayer(
      {
        id: 'rain-cloud',
        type: 'heatmap',
        source: 'rain',
        paint: {
          'heatmap-weight': ['get', 'weight'],
          'heatmap-intensity': STRENGTH,
          // the spread at any zoom, measured across the middle of England
          'heatmap-radius': ['interpolate', ['exponential', 2], ['zoom'], 5, 10, 12, 1280],
          // thins out close up, where the gauges themselves say how much fell
          'heatmap-opacity': ['interpolate', ['linear'], ['zoom'], GAUGES_FROM, 0.6, 12, 0.25]
        }
      },
      'streams'
    );
    target.addLayer(
      {
        id: 'rain-lines',
        type: 'fill',
        source: 'showers',
        paint: {
          'fill-pattern': 'streaks',
          // or the squares show a seam where they meet
          'fill-antialias': false,
          'fill-opacity': [
            'interpolate',
            ['linear'],
            ['zoom'],
            GAUGES_FROM,
            ['interpolate', ['linear'], ['get', 'density'], 0.1, 0.2, 1, 0.6],
            10,
            0
          ]
        }
      },
      'streams'
    );
    target.addLayer({
      id: 'outlines-fill',
      type: 'fill',
      source: 'outlines',
      paint: { 'fill-opacity': 0.18 }
    });
    target.addLayer({
      id: 'outlines-line',
      type: 'line',
      source: 'outlines',
      paint: { 'line-width': 1.5 }
    });
    target.addLayer({
      id: 'rain',
      type: 'circle',
      source: 'rain',
      minzoom: GAUGES_FROM,
      paint: {
        'circle-radius': ['interpolate', ['linear'], ['get', 'mm'], 0, 1.5, 0.2, 4, 1, 8, 4, 14],
        'circle-opacity': ['case', ['>', ['get', 'mm'], 0], 0.55, 0.25],
        'circle-stroke-width': ['case', ['>', ['get', 'mm'], 0], 1, 0]
      }
    });
    target.addLayer({
      id: 'gauges',
      type: 'symbol',
      source: 'gauges',
      layout: {
        'icon-image': ['get', 'icon'],
        // above normal is the one worth seeing from across the room
        'icon-size': [
          'interpolate',
          ['linear'],
          ['zoom'],
          6,
          ['case', ['==', ['get', 'rank'], 0], 0.6, 0.45],
          10,
          ['case', ['==', ['get', 'rank'], 0], 0.95, 0.7],
          14,
          ['case', ['==', ['get', 'rank'], 0], 1.35, 1]
        ],
        'icon-allow-overlap': true,
        'symbol-sort-key': ['-', 3, ['get', 'rank']]
      }
    });
    target.addLayer({
      id: 'ring',
      type: 'circle',
      source: 'ring',
      paint: { 'circle-radius': 14, 'circle-color': 'transparent', 'circle-stroke-width': 2 }
    });
    target.addLayer({
      id: 'warnings',
      type: 'symbol',
      source: 'warnings',
      layout: {
        'icon-image': ['concat', 'w-', ['to-string', ['get', 'severity']]],
        'icon-size': ['interpolate', ['linear'], ['zoom'], 5, 0.8, 10, 1.1],
        'icon-allow-overlap': true,
        'symbol-sort-key': ['get', 'severity']
      }
    });
  }

  /** A heading and a line for whatever's under the pointer */
  function describe({ layer, properties: p }: MapGeoJSONFeature): [string, string] | undefined {
    if (layer.id === 'rain') return ['Rain gauge', p.label];
    if (layer.id === 'warnings') return [p.label, severityLabel[p.severity as 1 | 2 | 3]];
    const g = byId.get(layer.id === 'gauges' ? p.id : p.g);
    if (g && layer.id === 'gauges') return [g.name, reading(g)];
    if (g) return [p.n ?? g.river ?? g.name, `${g.name} gauge: ${reading(g)}`];
    if (p.n) return [p.n, 'No gauge on this stretch'];
  }

  function tip([heading, line]: [string, string]) {
    const box = document.createElement('span');
    box.append(Object.assign(document.createElement('strong'), { textContent: heading }), line);
    return box;
  }

  /** The most useful thing under a point, with a bit of slack for fingers */
  function under(target: Map, { x, y }: Point) {
    const layers = HITS.filter((id) => target.getLayoutProperty(id, 'visibility') !== 'none');
    const found = target.queryRenderedFeatures(
      [
        [x - 6, y - 6],
        [x + 6, y + 6]
      ],
      { layers }
    );
    return HITS.map((id) => found.find((f) => f.layer.id === id)).find(Boolean);
  }

  async function open({ layer, properties: p }: MapGeoJSONFeature) {
    const kind = { gauges: 'station', warnings: 'warning', rain: 'rain' }[layer.id];
    if (kind) return goto(`/${kind}/${p.id}`, { reset: false });
    if (byId.has(p.g)) return goto(`/station/${p.g}`, { reset: false });
    if (p.r === undefined) return;
    const { slug, gauges } = (await riverNames())[p.r];
    if (gauges) goto(`/river/${slug}`, { reset: false });
  }

  // a failed outline is forgotten, so the next pan has another go
  const fetchOutline = (id: string): Promise<Feature[]> =>
    fetch(`/api/areas/${id}`)
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`outline ${res.status}`))))
      .then(({ features }) => features)
      .catch(() => {
        outlines.delete(id);
        return [];
      });

  // flood area outlines are big, so each is fetched once, and only when it's in view close up
  async function outline(target: Map) {
    const data = live;
    if (!data) return;
    if (target.getZoom() >= OUTLINES_FROM) {
      const bounds = target.getBounds();
      for (const w of data.warnings)
        if (w.lat !== undefined && !outlines.has(w.id) && bounds.contains([w.lon!, w.lat]))
          outlines.set(w.id, fetchOutline(w.id));
    }
    const drawn = await Promise.all(
      data.warnings
        .filter((w) => outlines.has(w.id))
        .map(async (w) =>
          (await outlines.get(w.id)!).map((f) => ({
            ...f,
            properties: { id: w.id, severity: w.severity }
          }))
        )
    );
    if (data === live)
      target.getSource<GeoJSONSource>('outlines')?.setData(collection(drawn.flat()));
  }

  function listen(target: Map, popup: Popup) {
    target.on('mousemove', ({ point, lngLat }) => {
      const feature = under(target, point);
      const said = feature && describe(feature);
      target.getCanvas().style.cursor = said ? 'pointer' : '';
      if (said) popup.setLngLat(lngLat).setDOMContent(tip(said)).addTo(target);
      else popup.remove();
      spotlight.id =
        feature?.properties.g ??
        (feature?.layer.id === 'gauges' ? feature.properties.id : undefined);
      pointed = feature?.properties.r;
    });
    target.getCanvas().addEventListener('mouseleave', () => {
      popup.remove();
      spotlight.id = undefined;
      pointed = undefined;
    });
    target.on('click', ({ point }) => {
      const feature = under(target, point);
      if (feature) open(feature);
    });
    target.on('moveend', () => outline(target));
  }

  onMount(() => {
    let target: Map | undefined;
    let gone = false;
    import('maplibre-gl').then(
      ({ Map, Popup, NavigationControl, AttributionControl, setWorkerUrl }) => {
        if (gone) return;
        setWorkerUrl(worker);
        try {
          target = new Map({
            container,
            style: basemap(palette()),
            bounds: ENGLAND,
            fitBoundsOptions: { padding: padding(16) },
            maxBounds: [-12, 48, 6, 60],
            attributionControl: false,
            dragRotate: false,
            fadeDuration: calm.current ? 0 : 300
          });
        } catch {
          // no WebGL2, which is the browser's call rather than a bug of ours
          unsupported = true;
          return;
        }
        look(target, 0);
        target.addControl(new NavigationControl({ showCompass: false }), 'top-right');
        target.addControl(new AttributionControl({ compact: true }), 'top-right');
        // already compact, so maplibre never pops the credits open by itself
        container.querySelector('.maplibregl-ctrl-attrib')?.classList.add('maplibregl-compact');
        const popup = new Popup({
          closeButton: false,
          closeOnClick: false,
          offset: 12,
          className: 'tip'
        });
        target.on('load', () => {
          addLayers(target!);
          repaint(target!);
          listen(target!, popup);
          map = target;
        });
      }
    );
    return () => {
      gone = true;
      target?.remove();
    };
  });

  $effect(() => {
    if (!map || !live) return;
    map.getSource<GeoJSONSource>('gauges')!.setData(gauges(live));
    const wet = rain(live);
    map.getSource<GeoJSONSource>('rain')!.setData(wet);
    map.getSource<GeoJSONSource>('showers')!.setData(showers(wet));
    map.getSource<GeoJSONSource>('warnings')!.setData(warnings(live));
    const now = Date.now();
    for (const g of live.gauges) map.setFeatureState(reach(g.id), { p: position(g, now) ?? null });
    outline(map);
  });

  $effect(() => {
    if (!map) return;
    const kinds = (['river', 'tidal', 'ground'] as const).filter((kind) => shown[kind]);
    const focus = river?.stops.map((stop) => stop.id) ?? [];
    // whatever's picked gets drawn, even with its layer off
    const chosen = (kind: Picked['kind']): ExpressionSpecification => [
      '==',
      ['get', 'id'],
      picked?.kind === kind ? picked.id : ''
    ];
    // zoomed out the rivers do the talking, but boreholes have no river to colour
    map.setFilter('gauges', [
      'any',
      chosen('station'),
      [
        'all',
        ['in', ['get', 'kind'], ['literal', kinds]],
        [
          'any',
          ['>=', ['zoom'], GAUGES_FROM],
          ['==', ['get', 'kind'], 'ground'],
          ['in', ['get', 'id'], ['literal', focus]]
        ]
      ]
    ]);
    map.setFilter('rain', shown.rain ? null : chosen('rain'));
    for (const layer of ['rain-cloud', 'rain-lines'])
      map.setLayoutProperty(layer, 'visibility', shown.rain ? 'visible' : 'none');
    for (const layer of ['warnings', 'outlines-fill', 'outlines-line'])
      map.setFilter(layer, shown.warnings ? null : chosen('warning'));
    const network = [
      'streams',
      'river-lit',
      'reach-lit',
      'reaches',
      ...FLOWS,
      'river-names',
      'network-hit'
    ];
    for (const layer of network)
      map.setLayoutProperty(layer, 'visibility', shown.river ? 'visible' : 'none');
  });

  $effect(() => {
    theme.dark;
    if (map) repaint(map);
  });

  $effect(() => {
    if (!map) return;
    for (const id of FLOWS) map.setFilter(id, ['in', ['get', 'g'], ['literal', rising]]);
    if (calm.current || !rising.length || !shown.river) return;
    const target = map;
    let frame = 0;
    let last = 0;
    let request = 0;
    const tick = (now: number) => {
      if (now - last > 70 && target.getZoom() >= FLOW_FROM) {
        last = now;
        frame = (frame + 1) % FLOWS.length;
        FLOWS.forEach((id, i) => target.setPaintProperty(id, 'line-layer-opacity', +(i === frame)));
      }
      request = requestAnimationFrame(tick);
    };
    request = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(request);
  });

  // the river pointed at and the one in focus get a casing all along them
  let glowing: number[] = [];
  $effect(() => {
    if (!map) return;
    for (const id of glowing) map.removeFeatureState(whole(id), 'glow');
    glowing = [river?.index, pointed].filter((id) => id !== undefined);
    if (river) map.setFeatureState(whole(river.index), { glow: 'focus' });
    if (pointed !== undefined) map.setFeatureState(whole(pointed), { glow: 'pointed' });
  });

  // the picked gauge and whatever's pointed at get a casing, all along their stretch
  let lit = new Set<string>();
  $effect(() => {
    if (!map) return;
    const next = new Set([picked?.kind === 'station' ? picked.id : '', spotlight.id ?? '']);
    next.delete('');
    for (const id of lit) if (!next.has(id)) map.setFeatureState(reach(id), { lit: false });
    for (const id of next) if (!lit.has(id)) map.setFeatureState(reach(id), { lit: true });
    lit = next;
  });

  $effect(() => {
    if (!map) return;
    const id = picked?.kind === 'station' ? picked.id : '';
    const keep = river?.stops.map((stop) => stop.id) ?? (id ? [id] : []);
    const spot =
      picked?.kind !== 'warning' && place?.lat !== undefined && point(place.lon!, place.lat);
    map.getSource<GeoJSONSource>('ring')!.setData(spot || collection([]));
    map.setPaintProperty(
      'gauges',
      'icon-opacity',
      keep.length ? ['case', ['in', ['get', 'id'], ['literal', keep]], 1, 0.25] : 1
    );
    for (const [layer, value] of Object.entries(opacity(river?.index)))
      map.setPaintProperty(layer, 'line-opacity', value);
  });

  function fly(target: Map, { kind }: Picked, duration: number) {
    if (kind === 'river' && river)
      return target.fitBounds(river.bounds, { padding: padding(40), maxZoom: 13, duration });
    if (place?.lat === undefined) return;
    target.flyTo({
      center: [place.lon!, place.lat],
      zoom: Math.max(target.getZoom(), kind === 'warning' ? 10 : 11),
      duration
    });
  }

  // where the map was before anything was picked, to go back to after
  let overview: CameraOptions | undefined;
  let seen: Picked | undefined;

  function look(target: Map, duration = calm.current ? 0 : 1200) {
    seen = picked;
    if (picked) {
      overview ??= { center: target.getCenter(), zoom: target.getZoom() };
      fly(target, picked, duration);
    } else if (overview) {
      target.easeTo({ ...overview, duration });
      overview = undefined;
    }
  }

  $effect(() => {
    if (map && picked !== seen) untrack(() => look(map!));
  });
</script>

<div class="map" class:dark={theme.dark} bind:this={container}>
  {#if unsupported}
    <p class="unsupported">
      This browser can't draw the map, as it needs WebGL2. Search and the gauge pages still work.
    </p>
  {/if}
</div>

<style>
  .map {
    position: absolute;
    inset: 0;
    background: var(--map-land);

    .unsupported {
      display: grid;
      place-content: center;
      height: 100%;
      padding: var(--space-6);
      text-align: center;
      color: var(--ink-soft);
    }

    :global(.tip .maplibregl-popup-content) {
      padding: var(--space-1) var(--space-2);
      font: 400 0.8125rem/1.35 var(--font);
      color: var(--ink-soft);
      background: var(--stone);
      border-radius: var(--radius);
      box-shadow: 0 1px 0 var(--incise);
    }

    :global(.tip span) {
      display: grid;
    }

    :global(.tip strong) {
      font-weight: 650;
      color: var(--ink);
    }

    :global(.tip .maplibregl-popup-tip) {
      display: none;
    }

    :global(.maplibregl-ctrl-group),
    :global(.maplibregl-ctrl-attrib) {
      color: var(--ink-soft);
      background: var(--stone);
      box-shadow: 0 1px 0 var(--incise);
    }

    :global(.maplibregl-ctrl-attrib a) {
      color: inherit;
    }

    &.dark :global(.maplibregl-ctrl-icon) {
      filter: invert(1);
    }
  }
</style>
