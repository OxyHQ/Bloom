// The slice of maplibre-gl 6.21.0 (`maplibre-gl.min.js`, vendored) that `map.ts` drives. Not embedded (a declaration file).

export type LngLatLike = [number, number];

export interface LngLat {
  lng: number;
  lat: number;
  wrap(): LngLat;
}

export interface LngLatBounds {
  getWest(): number;
  getSouth(): number;
  getEast(): number;
  getNorth(): number;
}

export interface MapEvent {
  originalEvent?: Event;
  lngLat?: LngLat;
  [key: string]: unknown;
}

export interface FitBoundsOptions {
  padding?: number;
  maxZoom?: number;
  duration?: number;
}

export interface MapOptions {
  container: HTMLElement;
  style: string;
  center?: LngLatLike;
  zoom?: number;
  bounds?: [LngLatLike, LngLatLike];
  fitBoundsOptions?: FitBoundsOptions;
  attributionControl?: false;
  dragRotate?: boolean;
  pitchWithRotate?: boolean;
  touchPitch?: boolean;
  maxPitch?: number;
}

export declare class Map {
  constructor(options: MapOptions);
  on(type: string, listener: (event: MapEvent) => void): this;
  off(type: string, listener: (event: MapEvent) => void): this;
  remove(): void;
  setStyle(style: string): this;
  getCenter(): LngLat;
  getZoom(): number;
  getBounds(): LngLatBounds;
  project(lngLat: LngLatLike): { x: number; y: number };
  isMoving(): boolean;
  getCanvasContainer(): HTMLElement;
  easeTo(
    options: { center?: LngLatLike; zoom?: number; duration?: number },
    eventData?: object,
  ): this;
  jumpTo(options: { center?: LngLatLike; zoom?: number }, eventData?: object): this;
  fitBounds(
    bounds: [LngLatLike, LngLatLike],
    options?: FitBoundsOptions,
    eventData?: object,
  ): this;
  touchZoomRotate: { disableRotation(): void };
}

export declare function setWorkerUrl(url: string): void;
