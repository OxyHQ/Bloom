/**
 * The web's characters where the browser has no `Intl.Segmenter`. Every browser Bloom's apps
 * support has one (Chrome 87, Safari 14.1, Firefox 125), so UAX #29's rules and their break
 * tables (uax29.ts, about 6 KB gzip) are a chunk of their own, which only such a browser loads,
 * from the moment the strings load: a page's boot carries none of them (Mention's `__common`).
 * Until the chunk is in, a character there is a code point.
 */
type Rules = (s: string) => number[];

let rules: Rules | undefined;
let requested = false;

function load(): void {
  if (requested) return;
  requested = true;
  import('./uax29').then(
    (module) => {
      rules = module.uax29Boundaries;
    },
    () => {
      // Not loaded (offline): characters stay code points.
    },
  );
}

if (typeof (Intl as { Segmenter?: unknown }).Segmenter !== 'function') load();

/** The UTF-16 offsets where each code point of `s` starts, then `s.length`. */
function codePoints(s: string): number[] {
  const out: number[] = [];
  for (let i = 0; i < s.length; ) {
    out.push(i);
    i += (s.codePointAt(i) as number) > 0xffff ? 2 : 1;
  }
  out.push(s.length);
  return out;
}

/** `s`'s boundaries by UAX #29's rules once their chunk is in; its code points before. */
export function ruleBoundaries(s: string): number[] {
  if (rules !== undefined) return rules(s);
  load();
  return codePoints(s);
}
