---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Performance
---

- A web build's first load asks only for what its address draws, without waiting: the page names the chunks the entry imports and
  the root route's (`data-bloom-route`), the Worker puts the chunks of another address's route in their place (`routeChunks`, from
  the bundler's lists), and the entry waits only for the screen in front (not the root's under a pushed screen, built when Back
  uncovers it). Another address's chunks are asked for before it is opened: a link pointed at, pressed or focused at once, and the
  tab bar's, the stack's and the page's links once the page has loaded and the pictures in the window have come (each with every
  chunk it imports, `route-chunks.<hash>.json`), then the `import lazy` views. Before, every screen of the app (~200 chunks on
  mention.org) was asked for at the first idle moment, taking the bandwidth of the first screen's pictures.
- The page paints before its stylesheet has loaded: its colours, fonts and the roots' rules are in its head
  (`<style id="bloom-first-paint">`), the stylesheet is asked for without holding the paint (`rel="preload"`), and the entry turns
  it on and draws once it has loaded. The display face's cuts are asked for behind the code (`fetchpriority="low"`).
- The server's first frame can be shown: an origin's document that names `firstFrame` (`"public"`, or `"signed-out"`, never shown
  to a reader the app said is signed in) has its `body` put in `[data-bloom-first-frame]`, shown from the first paint over the app,
  laid out unseen beneath it, until the app shows the same screen (no placeholder, no picture loading in the window; 4 s at most),
  then gone in the same frame. The Worker tells the origin it can (`X-Bloom-First-Frame: shown`); an origin that names none keeps
  its body as before.
- A minified chunk that reads a compiler temp (`$t1`) no scope declares fails the build, and a test loads every chunk of a routed
  build alone in a fresh page (#1769's class of bug).
- The page paints the app's colour in more than its background and text before any script runs: a preset's card, muted text,
  border and accent (`App(colorPreset:)`, `vars` of the head's prepaint) on a first visit, and the page's own as the runtime saved
  them on the next, so a server's first frame is drawn in the colour the app then shows.
