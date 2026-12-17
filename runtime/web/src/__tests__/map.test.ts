/** @jest-environment jsdom */
// `MapView` on the DOM (`map.ts`): maplibre-gl is loaded only when a map is drawn and only once; the engine is built once the box has a
// size and the program said what it opens on, at the camera asked for before it existed; a camera report says who moved it (the app's own
// moves and a resize are `.app`, anything else the person's); the markers' anchors follow the camera and leave with their view; and the
// price and cluster markers say their state. The engine is a stand-in (`setMapLoader`): what it was told is what is checked.

import { $signal, effect, root } from '../reactive';
import {
  applyCamera,
  mapAnchor,
  mapCamera,
  mapOpen,
  mapSession,
  mapStyle,
  mapSurface,
  movedByUser,
  setMapLoader,
} from '../map';
import { MapClusterMarker, MapPriceMarker } from '../map-markers';

type Listener = (event: Record<string, unknown>) => void;

interface FakeMap {
  options: Record<string, unknown>;
  calls: [string, unknown, unknown?][];
  listeners: Record<string, Listener[]>;
  center: { lat: number; lng: number };
  zoom: number;
  moving: boolean;
  removed: boolean;
  container: HTMLElement;
  fire(name: string, event?: Record<string, unknown>): void;
}

let made: FakeMap[] = [];
let loads = 0;

function fakeLibrary() {
  loads += 1;
  class FakeEngine {
    fake: FakeMap;
    touchZoomRotate = { disableRotation: () => this.fake.calls.push(['disableRotation', null]) };
    constructor(options: Record<string, unknown>) {
      const container = document.createElement('div');
      (options.container as HTMLElement).append(container);
      this.fake = {
        options,
        calls: [],
        listeners: {},
        center: { lat: 0, lng: 0 },
        zoom: 3,
        moving: false,
        removed: false,
        container,
        fire: (name, event = {}) => {
          for (const l of this.fake.listeners[name] ?? []) l(event);
        },
      };
      made.push(this.fake);
    }
    on(name: string, l: Listener) {
      this.fake.listeners[name] = [...(this.fake.listeners[name] ?? []), l];
      return this;
    }
    off(name: string, l: Listener) {
      this.fake.listeners[name] = (this.fake.listeners[name] ?? []).filter((x) => x !== l);
      return this;
    }
    remove() {
      this.fake.removed = true;
    }
    setStyle(style: string) {
      this.fake.calls.push(['setStyle', style]);
      return this;
    }
    getCenter() {
      const c = this.fake.center;
      return { ...c, wrap: () => c };
    }
    getZoom() {
      return this.fake.zoom;
    }
    getBounds() {
      return { getWest: () => -1, getSouth: () => -2, getEast: () => 1, getNorth: () => 2 };
    }
    project([lng, lat]: [number, number]) {
      return { x: lng * 10 + 0.4, y: lat * 10 };
    }
    isMoving() {
      return this.fake.moving;
    }
    getCanvasContainer() {
      return this.fake.container;
    }
    easeTo(options: unknown, data: unknown) {
      this.fake.calls.push(['easeTo', options, data]);
      return this;
    }
    jumpTo(options: unknown, data: unknown) {
      this.fake.calls.push(['jumpTo', options, data]);
      return this;
    }
    fitBounds(bounds: unknown, options: unknown, data: unknown) {
      this.fake.calls.push(['fitBounds', { bounds, options }, data]);
      return this;
    }
  }
  return Promise.resolve({
    Map: FakeEngine,
    setWorkerUrl: () => {},
  } as never);
}

/** The `i`th engine built. */
const engine = (i: number): FakeMap => {
  const made_ = made[i];
  if (!made_) throw new Error(`no engine ${i}`);
  return made_;
};

const flush = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => {
  made = [];
  loads = 0;
  setMapLoader(fakeLibrary);
});

afterAll(() => setMapLoader(null));

/** A surface over a new session, under its own root (`dispose` is the view going away). */
function draw(reports: [number[], boolean, boolean][] = [], presses: [number, number][] = []) {
  const session = mapSession();
  let dispose = () => {};
  const box = root((stop) => {
    dispose = stop;
    return mapSurface(
      session,
      (reading, user, settled) => reports.push([reading, user, settled]),
      (lat, lng) => presses.push([lat, lng]),
      document.createElement('span'),
    );
  }) as HTMLElement;
  document.body.append(box);
  return { session, box, dispose: () => dispose() };
}

test('a page that draws no map loads no engine', async () => {
  mapSession();
  await flush();
  expect(loads).toBe(0);
});

test('the box is the map from its first frame, and the engine waits for what it opens on', async () => {
  const { session, box } = draw();
  expect(box.className).toBe('bl-map');
  expect(box.querySelector('.bl-map-engine')).not.toBeNull();
  await flush();
  expect(made).toHaveLength(0);
  await flush();
  // No style yet: nothing is built.
  expect(made).toHaveLength(0);
  mapOpen(session, 'https://tiles.example/style.json', [0, 41.4, 2.17, 15]);
  await flush();
  expect(made).toHaveLength(1);
  expect(loads).toBe(1);
  const options = engine(0).options;
  expect(options.style).toBe('https://tiles.example/style.json');
  expect(options.center).toEqual([2.17, 41.4]);
  expect(options.zoom).toBe(15);
  expect(options.attributionControl).toBe(false);
  expect(options.dragRotate).toBe(false);
  expect(options.maxPitch).toBe(0);
  // The markers' layer moves into the engine's canvas container, so a drag on a marker pans the map.
  expect(engine(0).container.querySelector('.bl-map-layer')).not.toBeNull();
});

test('two maps load the engine once', async () => {
  for (const { session } of [draw(), draw()]) mapOpen(session, 's', []);
  await flush();
  expect(made).toHaveLength(2);
  expect(loads).toBe(1);
});

test('a camera asked for before the engine is where it opens; a box opens framed', async () => {
  const { session } = draw();
  mapOpen(session, 's', [0, 1, 2, 3]);
  mapCamera(session, [1, -3, 40, 3, 44, 24, -1], true);
  await flush();
  expect(engine(0).options.bounds).toEqual([
    [-3, 40],
    [3, 44],
  ]);
  expect(engine(0).options.fitBoundsOptions).toEqual({ padding: 24 });
  expect(engine(0).options.center).toBeUndefined();
});

test('the app moves the camera marked as its own; a new style keeps it where it is', async () => {
  const { session } = draw();
  mapOpen(session, 'light', []);
  await flush();
  const map = engine(0);
  expect(map.options.zoom).toBe(0);
  mapCamera(session, [0, 10, 20, 12], true);
  expect(map.calls.at(-1)).toEqual([
    'easeTo',
    { center: [20, 10], zoom: 12, duration: 500 },
    { bloomApp: true },
  ]);
  mapCamera(session, [1, 0, 1, 2, 3, 16, 15], false);
  expect(map.calls.at(-1)).toEqual([
    'fitBounds',
    {
      bounds: [
        [0, 1],
        [2, 3],
      ],
      options: { padding: 16, duration: 0, maxZoom: 15 },
    },
    { bloomApp: true },
  ]);
  mapCamera(session, [2, -1], true);
  expect(map.calls.at(-1)).toEqual(['easeTo', { zoom: 2, duration: 500 }, { bloomApp: true }]);
  mapStyle(session, 'dark');
  mapStyle(session, 'dark');
  expect(map.calls.filter(([name]) => name === 'setStyle')).toEqual([['setStyle', 'dark']]);
});

test('who moved the camera: the app’s marked moves and a resize are the app’s, anything else the person’s', () => {
  expect(movedByUser({ bloomApp: true })).toBe(false);
  expect(movedByUser({ originalEvent: new Event('mousemove') })).toBe(true);
  expect(movedByUser({})).toBe(true);
  const Entry = class {};
  (globalThis as { ResizeObserverEntry?: unknown }).ResizeObserverEntry = Entry;
  expect(movedByUser({ 0: new Entry() })).toBe(false);
  delete (globalThis as { ResizeObserverEntry?: unknown }).ResizeObserverEntry;
});

test('the camera is reported once loaded, throttled while it moves and settled at the end, with its source', async () => {
  const reports: [number[], boolean, boolean][] = [];
  const presses: [number, number][] = [];
  const { session } = draw(reports, presses);
  mapOpen(session, 's', []);
  await flush();
  const map = engine(0);
  map.center = { lat: 41, lng: 2 };
  map.fire('load');
  expect(reports).toEqual([[[41, 2, 3, -1, -2, 1, 2], false, true]]);
  map.fire('move', { originalEvent: new Event('pointermove') });
  map.fire('move', { originalEvent: new Event('pointermove') });
  expect(reports).toHaveLength(2);
  expect(reports[1]?.[1]).toBe(true);
  expect(reports[1]?.[2]).toBe(false);
  map.fire('moveend', { bloomApp: true });
  expect(reports.at(-1)).toEqual([[41, 2, 3, -1, -2, 1, 2], false, true]);
  // A load while a move is under way leaves the report to that move's end.
  map.moving = true;
  map.fire('load');
  expect(reports).toHaveLength(3);
  // A press on the ground is the map's; one on a marker is the marker's.
  map.fire('click', {
    lngLat: { wrap: () => ({ lat: 5, lng: 6 }) },
    originalEvent: { target: map.container },
  });
  const marker = document.createElement('div');
  marker.className = 'bl-map-anchor';
  map.container.append(marker);
  map.fire('click', {
    lngLat: { wrap: () => ({ lat: 7, lng: 8 }) },
    originalEvent: { target: marker },
  });
  expect(presses).toEqual([[5, 6]]);
});

test('anchors are placed on their points, follow the camera, and leave with their view', async () => {
  const { session } = draw();
  mapOpen(session, 's', []);
  await flush();
  const map = engine(0);
  const [shown, setShown] = $signal(true);
  const host = document.createElement('div');
  let anchors: HTMLElement[] = [];
  root(() =>
    effect(() => {
      host.replaceChildren();
      anchors = [];
      if (!shown()) return;
      for (const [lat, lng] of [
        [1, 2],
        [3, 4],
      ] as const) {
        const a = mapAnchor(session, lat, lng, document.createTextNode('€1')) as HTMLElement;
        anchors.push(a);
        host.append(a);
      }
    }),
  );
  expect(anchors.map((a) => a.className)).toEqual(['bl-map-anchor', 'bl-map-anchor']);
  expect(anchors.map((a) => a.style.translate)).toEqual(['20px 10px', '40px 30px']);
  expect(session.anchors.size).toBe(2);
  // The camera moved: every anchor follows.
  const placed = anchors[0] as HTMLElement;
  placed.style.translate = '';
  map.fire('move', { bloomApp: true });
  expect(placed.style.translate).toBe('20px 10px');
  setShown(false);
  await flush();
  expect(session.anchors.size).toBe(0);
});

test('the surface going away removes its engine; a surface drawn again opens where it was', async () => {
  const { session, dispose } = draw();
  mapOpen(session, 's', []);
  await flush();
  engine(0).center = { lat: 9, lng: 8 };
  engine(0).zoom = 7;
  dispose();
  expect(engine(0).removed).toBe(true);
  expect(session.map).toBeUndefined();
  expect(session.opening).toEqual([0, 9, 8, 7]);
});

test('applyCamera ignores a camera it cannot read', () => {
  const calls: unknown[] = [];
  const map = {
    easeTo: (...a: unknown[]) => calls.push(a),
    fitBounds: (...a: unknown[]) => calls.push(a),
    getZoom: () => 1,
  };
  applyCamera(map as never, [0, 1], true);
  applyCamera(map as never, [7], true);
  expect(calls).toEqual([]);
});

test('the markers say their state and size', () => {
  const [state, setState] = $signal<string>('default');
  const price = root(() => {
    const e = MapPriceMarker('€950');
    e.$own?.style?.(state as never);
    e.$own?.size?.('compact' as never);
    return e;
  });
  expect(price.tagName).toBe('SPAN');
  expect(price.textContent).toBe('€950');
  expect(price.classList.contains('bl-map-price-compact')).toBe(true);
  expect(price.getAttribute('aria-pressed')).toBe('false');
  setState('active');
  return flush().then(() => {
    expect(price.classList.contains('bl-map-marker-active')).toBe(true);
    expect(price.getAttribute('aria-pressed')).toBe('true');
    const cluster = root(() => MapClusterMarker(12));
    expect(cluster.textContent).toBe('12');
    expect(cluster.classList.contains('bl-map-cluster')).toBe(true);
    expect(cluster.classList.contains('bl-map-marker-default')).toBe(true);
  });
});

test('maplibre-gl and its worker are only ever imported lazily: no module of the runtime holds them in the main bundle', () => {
  const { readdirSync, readFileSync } = require('node:fs') as typeof import('node:fs');
  const { join } = require('node:path') as typeof import('node:path');
  const src = join(__dirname, '..');
  const offenders: string[] = [];
  const dynamic: string[] = [];
  for (const file of readdirSync(src)) {
    if (!file.endsWith('.ts')) continue;
    const text = readFileSync(join(src, file), 'utf8');
    for (const line of text.split('\n')) {
      if (!line.includes('vendor/maplibre-gl')) continue;
      if (/^\s*import\(|import\('\.\/vendor\/maplibre-gl/.test(line)) dynamic.push(file);
      else if (
        /^\s*(import|export)\b(?!\s+type\b)/.test(line) ||
        (/\bfrom\s+'\.\/vendor\/maplibre-gl/.test(line) && !/^\s*import type\b/.test(line))
      )
        offenders.push(`${file}: ${line.trim()}`);
    }
  }
  expect(offenders).toEqual([]);
  expect(dynamic).toContain('map.ts');
});
