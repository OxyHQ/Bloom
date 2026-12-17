// `MapView` (Map.bloom) on the web: the DOM runtime's map (`runtime/web/src/map.ts`), which loads maplibre-gl only when a map is
// drawn. Its own file, not `map.ts`, so a case-blind file system never reads it as `Map.ts`.

export {
  mapAnchor,
  mapCamera,
  mapOpen,
  mapSession,
  mapStyle,
  mapSurface,
} from '@oxy.so/bloom-language/dom';
