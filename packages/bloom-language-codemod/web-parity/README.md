# Web parity gate

Proves a converted app draws what the original draws. It renders the ORIGINAL web build and the CONVERTED web build
in the same states, from the same recorded network, with the page clock frozen, and extracts every visible element
(box, own text box, 60 computed style properties, markup class, the React components that own it). It fails
(exit 1) when any element of the original

- has no counterpart in the converted page (`missing`), or the converted page paints something the original does not (`extra`);
- moves or resizes more than 1 px (box or text box);
- changes text, an image source or a computed style: colour (to one channel step), font, size, weight, line height,
  radius, border, shadow, opacity, overflow, display, padding, margin, gap and the rest of `STYLE_PROPS` in `extract.mjs`.

The original is the oracle; nothing here is ever written from how a page looks. The converted source comes from the
codemod, from the `.tsx` of the original.

## Run it

```bash
# 1. the two web builds, served (any static server with a single-page fallback works)
node web-parity/parity.mjs serve <original dist> 4325 &
node web-parity/parity.mjs serve <converted dist> 4326 &

# 2. once, or when the original's data changes: record the network of each route from the original into har/
node web-parity/parity.mjs record --original http://localhost:4325

# 3. the gate: every case of cases.json (or --only home-1280-light,hover-explore)
node web-parity/parity.mjs run --original http://localhost:4325 --candidate http://localhost:4326 \
  --out parity-out [--manifest conversion.json]
```

`parity-out/` holds `report.md` (a row per state, a column per component, a row per file with `--manifest`),
`report.json`, the extractions (`o-<case>.json`, `c-<case>.json`), the screenshots and, for a state that deviates,
`sbs/<case>.png`: original next to converted with a red frame on each deviating element.

`node web-parity/parity.mjs check <dir>` compares stored extractions with no browser (the regression test uses it).

Playwright is not a dependency: `PARITY_PLAYWRIGHT` is a path inside a project that has `playwright-core`
(default: the Gemies checkout) and `PARITY_CHROME` the browser (default: puppeteer's chrome-headless-shell).

## Elements the original does not draw twice the same

The original is rendered three times per state. An element that differs between those renders (the Explore
page's list measures its height a beat late, now and then) is `unstable in the original`: it is left out of the
count, reported in its own column, and stored in `o-<case>.json` (`unstable`), so a state is never judged on noise
the original itself makes.

## A recorded network and the browser's CORS

A response recorded from `http://localhost:4325` allows that origin only. `extract.mjs` copies the HAR with each
`access-control-allow-origin` set to the origin of the page it answers (`harFor`), so the converted app can be
served on any port. `har/profile.zip` holds a public profile of a real person and is not committed:
run `record` to make it.

## Cases

`cases.json` is the manifest: routes (with their recorded network), widths, themes, hover states and the components
reported by name. The default is the pilot's 15 states: home and explore at 1280, 1024 and 390, light and dark,
and the hover of `Explore`, `Settings` and a like button.

## What it needs of the converted build

To say which file an element came from, the converted build keeps its function names (`expo export --no-minify`):
the owners are read from React's fibers. A build that minifies still gets the whole-page numbers.
