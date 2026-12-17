// `MapView` (the standard library's Map.bloom) on the web: a map drawn by maplibre-gl 6.21.0, vendored byte for byte
// (`vendor/maplibre-gl.min.js`, its licence beside it) and fetched as a chunk of its own, with its tile worker's text
// (`vendor/maplibre-gl-worker.min.js`), the first time a map is drawn: a page that never draws one never loads either. The
// worker starts from a `blob:` URL of that text (maplibre-gl looks for it beside its own file, which a bundled chunk is not).
//
// The surface (`.bl-map`) is the map's box from its first frame, painted with the page's muted surface while the engine loads,
// never a spinner. The engine is built once the program has said what it opens on (`mapOpen`: its style and its first camera);
// it measures its box itself and follows its size. It is north up and flat (no rotation, no tilt), with no controls of its own
// (the caller draws its credit in the view's overlay). A camera asked for before the engine is (`mapCamera`) is where it opens.
//
// The camera is reported as maplibre-gl moves it: throttled while it moves, settled at its end, and once when the map has
// loaded. Who moved it travels with the report: a move this file made (its `easeTo`, `fitBounds`, `jumpTo`, marked with
// `bloomApp`) and a resize of the box are the app's, a move with no mark (a drag, a pinch, a wheel, the keyboard, and the glide
// after them) is the person's.
//
// The markers are the program's own views, each in an anchor (`mapAnchor`) placed on its coordinate's point as the camera moves
// and centred on it by CSS. The layer that holds them is moved into maplibre-gl's canvas container when the engine is built, so
// a drag that starts on a marker pans the map as one on the ground does; a press on a marker is the marker's, never the map's
// `onPress`. Their order is the program's (the active marker last, drawn above the others).

import { type Child, el, insert } from './core';
import { isGetter, onCleanup, type Value } from './reactive';
import type { Map as Engine, MapEvent } from './vendor/maplibre-gl.min.js';

type MapLibre = typeof import('./vendor/maplibre-gl.min.js');

/** How often the camera is reported while it moves. */
export const MAP_MOVE_REPORT_MS = 100;
/** How long the app's camera takes to get somewhere, animated. */
export const MAP_MOVE_MS = 500;

const importEngine = (): Promise<MapLibre> =>
  Promise.all([
    import('./vendor/maplibre-gl.min.js'),
    import('./vendor/maplibre-gl-worker.min.js'),
  ]).then(([library, worker]) => {
    library.setWorkerUrl(
      URL.createObjectURL(new Blob([worker.default], { type: 'text/javascript' })),
    );
    return library;
  });
let engineLoader: () => Promise<MapLibre> = importEngine;
let engineLoading: Promise<MapLibre | null> | null = null;

/** maplibre-gl, fetched once (null when it could not be). */
function library(): Promise<MapLibre | null> {
  engineLoading ??= engineLoader().catch(() => null);
  return engineLoading;
}

/** Tests: what loads maplibre-gl (`null` restores the vendored chunks). */
export function setMapLoader(next: (() => Promise<MapLibre>) | null): void {
  engineLoader = next ?? importEngine;
  engineLoading = null;
}

/** A marker's anchor: its element and the point it stands on. */
interface Anchor {
  e: HTMLElement;
  longitude: number;
  latitude: number;
}

/** What the runtime keeps of one map. */
export interface MapSession {
  map: Engine | undefined;
  /** The style's URL, once the program said it. */
  style: string | undefined;
  /** The camera it opens on (`cameraParts`), once the program said it. */
  opening: readonly number[] | undefined;
  /** A camera asked for before the engine was built: where it opens instead. */
  pending: readonly number[] | undefined;
  anchors: Set<Anchor>;
  /** Builds the engine when everything it needs is there (the surface's). */
  ready: (() => void) | undefined;
}

export function mapSession(): MapSession {
  return {
    map: undefined,
    style: undefined,
    opening: undefined,
    pending: undefined,
    anchors: new Set(),
    ready: undefined,
  };
}

/** What a move this file made carries, so its reports say `.app`. */
const APP = { bloomApp: true };

/**
 * Who moved the camera: the person, unless the move carries this file's mark or is maplibre-gl's own after its box was
 * resized (its ResizeObserver's entries are the move's data).
 */
export function movedByUser(event: unknown): boolean {
  const data = event as { bloomApp?: unknown; 0?: unknown } | null | undefined;
  if (data?.bloomApp === true) return false;
  return !(typeof ResizeObserverEntry !== 'undefined' && data?.[0] instanceof ResizeObserverEntry);
}

/** The camera: latitude, longitude, zoom, west, south, east, north. */
export function cameraReading(map: Engine): number[] {
  const center = map.getCenter();
  const box = map.getBounds();
  return [
    center.lat,
    center.lng,
    map.getZoom(),
    box.getWest(),
    box.getSouth(),
    box.getEast(),
    box.getNorth(),
  ];
}

/** A camera as Map.bloom's `cameraParts` writes it, read. */
export type CameraTarget =
  | { kind: 'center'; latitude: number; longitude: number; zoom: number | undefined }
  | {
      kind: 'bounds';
      box: [[number, number], [number, number]];
      padding: number;
      maxZoom: number | undefined;
    }
  | { kind: 'zoomBy'; levels: number };

/** `[0, latitude, longitude, zoom]`, `[1, west, south, east, north, padding, maxZoom]` or `[2, levels]` (a zoom under 0 is none). */
export function cameraTarget(parts: readonly number[]): CameraTarget | null {
  const [kind, a = 0, b = 0, c = -1, d = 0, e = 0, f = -1] = parts;
  if (kind === 0 && parts.length >= 4)
    return { kind: 'center', latitude: a, longitude: b, zoom: c >= 0 ? c : undefined };
  if (kind === 1 && parts.length >= 7)
    return {
      kind: 'bounds',
      box: [
        [a, b],
        [c, d],
      ],
      padding: e,
      maxZoom: f >= 0 ? f : undefined,
    };
  if (kind === 2 && parts.length >= 2) return { kind: 'zoomBy', levels: a };
  return null;
}

/** Moves `map` to `parts` (Map.bloom's `cameraParts`), marked as the app's. */
export function applyCamera(map: Engine, parts: readonly number[], animated: boolean): void {
  const duration = animated ? MAP_MOVE_MS : 0;
  const target = cameraTarget(parts);
  if (target?.kind === 'center') {
    const { latitude, longitude, zoom } = target;
    map.easeTo(
      { center: [longitude, latitude], ...(zoom !== undefined ? { zoom } : {}), duration },
      APP,
    );
  } else if (target?.kind === 'bounds') {
    const { box, padding, maxZoom } = target;
    map.fitBounds(box, { padding, duration, ...(maxZoom !== undefined ? { maxZoom } : {}) }, APP);
  } else if (target?.kind === 'zoomBy') {
    map.easeTo({ zoom: map.getZoom() + target.levels, duration }, APP);
  }
}

/** A view argument as built: a view the compiler passes as a function to build is built here. */
function built(view: Child | (() => Child)): Child {
  return typeof view === 'function' && !isGetter(view as Value<unknown>)
    ? (view as () => Child)()
    : (view as Child);
}

/** Places every anchor on its point of the map's camera now. */
function placeAnchors(session: MapSession): void {
  for (const anchor of session.anchors) place(session, anchor);
}

function place(session: MapSession, anchor: Anchor): void {
  const map = session.map;
  if (!map) return;
  const at = map.project([anchor.longitude, anchor.latitude]);
  anchor.e.style.translate = `${Math.round(at.x)}px ${Math.round(at.y)}px`;
}

/**
 * The map's surface: a box that fills its frame, and, once the program said what it opens on, maplibre-gl drawing in it with
 * `layer` (the anchors) over the ground.
 */
export function mapSurface(
  session: MapSession,
  onCamera: (reading: number[], user: boolean, settled: boolean) => void,
  onMapPress: (latitude: number, longitude: number) => void,
  layer: Child | (() => Child),
): Node {
  const box = el('div', 'bl-map');
  const ground = el('div', 'bl-map-engine');
  const markers = el('div', 'bl-map-layer');
  insert(markers, built(layer));
  box.append(ground, markers);

  let gone = false;
  let detach: (() => void) | undefined;
  const build = () => {
    if (gone || session.map || session.style === undefined) return;
    void library().then((maplibre) => {
      if (!maplibre || gone || session.map || session.style === undefined) return;
      const opening = cameraTarget(session.pending ?? session.opening ?? []);
      session.pending = undefined;
      const camera =
        opening?.kind === 'bounds'
          ? {
              bounds: opening.box,
              fitBoundsOptions: {
                padding: opening.padding,
                ...(opening.maxZoom !== undefined ? { maxZoom: opening.maxZoom } : {}),
              },
            }
          : opening?.kind === 'center'
            ? {
                center: [opening.longitude, opening.latitude] as [number, number],
                ...(opening.zoom !== undefined ? { zoom: opening.zoom } : {}),
              }
            : { center: [0, 0] as [number, number], zoom: 0 };
      const map = new maplibre.Map({
        container: ground,
        style: session.style,
        attributionControl: false,
        dragRotate: false,
        pitchWithRotate: false,
        touchPitch: false,
        maxPitch: 0,
        ...camera,
      });
      map.touchZoomRotate.disableRotation();
      session.map = map;
      map.getCanvasContainer().append(markers);
      detach = attach(session, map, onCamera, onMapPress);
      placeAnchors(session);
    });
  };
  session.ready = build;

  onCleanup(() => {
    gone = true;
    detach?.();
    const map = session.map;
    if (map) {
      // A surface drawn again for the same session opens where this one was.
      const [latitude = 0, longitude = 0, zoom = 0] = cameraReading(map);
      session.opening = [0, latitude, longitude, zoom];
      map.remove();
    }
    session.map = undefined;
    if (session.ready === build) session.ready = undefined;
  });
  build();
  return box;
}

/** maplibre-gl's events as the program's reports, and the anchors kept on their points. Returns the detach. */
function attach(
  session: MapSession,
  map: Engine,
  onCamera: (reading: number[], user: boolean, settled: boolean) => void,
  onMapPress: (latitude: number, longitude: number) => void,
  now: () => number = Date.now,
): () => void {
  let lastMove = 0;
  const onLoad = () => {
    // The camera it opened at, settled and the app's; a move under way reports its own end.
    if (!map.isMoving()) onCamera(cameraReading(map), false, true);
  };
  const onMove = (event: MapEvent) => {
    placeAnchors(session);
    const at = now();
    if (at - lastMove < MAP_MOVE_REPORT_MS) return;
    lastMove = at;
    onCamera(cameraReading(map), movedByUser(event), false);
  };
  const onMoveEnd = (event: MapEvent) => {
    placeAnchors(session);
    lastMove = 0;
    onCamera(cameraReading(map), movedByUser(event), true);
  };
  const onResize = () => placeAnchors(session);
  const onClick = (event: MapEvent) => {
    const target = event.originalEvent?.target as Element | null | undefined;
    if (target?.closest?.('.bl-map-anchor')) return;
    const at = event.lngLat?.wrap();
    if (at) onMapPress(at.lat, at.lng);
  };
  map.on('load', onLoad);
  map.on('move', onMove);
  map.on('moveend', onMoveEnd);
  map.on('resize', onResize);
  map.on('click', onClick);
  return () => {
    map.off('load', onLoad);
    map.off('move', onMove);
    map.off('moveend', onMoveEnd);
    map.off('resize', onResize);
    map.off('click', onClick);
  };
}

/** What the map opens on: the style's URL and the first camera (empty: the whole world). */
export function mapOpen(session: MapSession, style: string, camera: readonly number[]): void {
  session.style = style;
  if (camera.length > 0) session.opening = camera;
  session.ready?.();
}

/** Draws the map with another style, where it is. */
export function mapStyle(session: MapSession, style: string): void {
  if (session.style === style) return;
  session.style = style;
  session.map?.setStyle(style);
}

/** Moves the camera; before the engine is built, it is where the map opens. */
export function mapCamera(session: MapSession, camera: readonly number[], animated: boolean): void {
  if (camera.length === 0) return;
  if (!session.map) {
    // A zoom by a step needs a camera to step from: before the engine, there is none to keep.
    if (camera[0] !== 2) session.pending = camera;
    return;
  }
  applyCamera(session.map, camera, animated);
}

/** `content`, centred on the point at `latitude`, `longitude` of the session's map, kept there as the camera moves. */
export function mapAnchor(
  session: MapSession,
  latitude: number,
  longitude: number,
  content: Child | (() => Child),
): Node {
  const e = el('div', 'bl-map-anchor');
  insert(e, built(content));
  const anchor: Anchor = { e, latitude, longitude };
  session.anchors.add(anchor);
  place(session, anchor);
  onCleanup(() => session.anchors.delete(anchor));
  return e;
}
