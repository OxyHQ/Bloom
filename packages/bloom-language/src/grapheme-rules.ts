// Native (Hermes, which has no `Intl.Segmenter`): UAX #29's rules, loaded with the strings
// (text.ts). The web loads them only where a browser lacks the segmenter (grapheme-rules.web.ts).
export { uax29Boundaries as ruleBoundaries } from './uax29';
