# The sweep: a navigation's transition

`push(route, transition: .sweep(from: .top))` turns the screen behind a band of colour that crosses it. It is Liquid Glass UI's Sweep
(`sweepPage`, https://github.com/bilalgursen/liquid-glass, MIT), which ports glimm's "Upgrade to Pro" band (glimm.dev, MIT): a page
transition, not a glass effect. An app chooses it for one navigation; nothing has it by default, and every other `push` is Bloom's own
change of screen (`morph.ts`: the toolbars turn into the next screen's).

## The API

```swift
Button("Pay") { push(Route.paid, transition: .sweep(from: .center)) }   // a ring out of the pressed button
Button("Start") { replace(Route.home, transition: .sweep()) }           // a band from the top
push(Route.post(id: id))                                                // unchanged: `.automatic`
```

- `NavigationTransition`: `.automatic` (the default of `push` and `replace`) or `.sweep(from: SweepEdge = .top)`.
- `SweepEdge`: `.top`, `.bottom`, `.leading`, `.trailing` (the sides the writing starts and ends on; left and right in a left-to-right
  page) or `.center`, a ring that opens from the control that was pressed (the target of the press being handled, else the focused
  element, else the middle of the screen). The band of a side is aimed in line with that control.
- `push(href:)` and `replace(href:)` take no transition yet: a navigation that wants one names its route.

Use it for the one step that changes everything (signing in, paying, the end of an onboarding, opening the product), never for every link:
it takes the whole screen for under two seconds. A press, a scroll or a key ends it at once, and the press reaches what is under it.

## What it draws

**Web** (`runtime/web/src/sweep.ts`, loaded on the first sweep, not with the page: 22 KB minified, 8 KB brotli). The change runs inside a
view transition: the browser's cross-fade is off, the old screen's picture stays in front and is cut each frame (a paused `clip-path`
animation on `::view-transition-old(root)`) to what is still ahead of the band, and a WebGL canvas with a transition layer of its own draws
the band: the reference's shader (a Gaussian crest, `exp(−d² × 15)`, whose ends trail its middle on a parabola, coloured by the cosine
palette cyan, blue, indigo, purple) with the reference's numbers (`SWEEP`: run 1700 ms along `peek + (1 − peek)(1 − (1 − k)^2.4)`, ramp
140 ms, alpha 1.1, brightness 1.8, swell 0.3…). The band comes up at its edge for 175 ms, the screen turns, and the transition ends as soon
as the band's front has left the screen; the band fades out over the rest of its run. Then the canvas leaves the page and no frame is asked
for. Nothing plays under reduced motion, without WebGL or view transitions, on a hidden page, or while another sweep plays: the screen
changes as it always does.

**Android and iOS** accept the option and play their own push (`Navigation.kt`, `BloomUI/Nodes/Navigation.swift` mirror the types). An
Android sweep would be a RuntimeShader over the navigation stack with a picture of the old screen; it is not built, because nothing here
could check it on a device.

## What is the reference's and what is not

The shader, the cut polygon, the soft veil (`soft`, off by default), the ring kept clear around the pressed control, the timing and every
number are the reference's. Not ported:

- **The wave and the lean.** Where WebGL2 is, the reference draws Jakub Antalik's wave, and before any turn it leans the page in towards
  where the band comes from. Both bend a picture of the page that the kit paints into a canvas element by element (`drawDom`, a second
  renderer of the whole page, taken again inside the frame the browser holds still). Bloom does not paint its pages twice, so it plays the
  band, which the reference itself plays wherever WebGL2 is missing: the same edges, colours and reveal. With no lean there is no ripple out
  of the control and no `sink`; `pullPage`/`warmSweep` have nothing to lean.
- **The wait.** The reference waits on work (a route that loads) for at least 1.5 s. A Bloom navigation has none, so it is asked with
  `gather: 0`, `hold: 0` and `snap` as long as the reference's blow after a wait (175 ms).
- **Colours of your own.** `sweepPage` takes four (`colors`, the front with a wake, line and specks); the `.bloom` API does not yet: a
  colour role is read in composition on Android, and a navigation's action is not.
- **Precision.** The reference's `mediump` is half floats on a phone's GPU: a ring drew nothing past 128 CSS px from where it opened (a
  distance in pixels, squared, passes 65504). The shader asks for `highp` where the GPU has it.
- **Names held off.** The page's own view transition names are found by their inline style (Bloom names only the toolbar's controls,
  inline), not by reading every element's computed style.

## Cost (Pixel 10 Pro, Chrome, Mention's Home, 412 × 800)

| | |
| --- | --- |
| While the band runs | p50 16.7 ms, p95 16.8 ms between frames; no frame over 20 ms |
| The turn | 2 to 3 frames of 25 to 33 ms while the browser takes the pictures of the two screens |
| The first sweep | one frame of 50 to 100 ms: the WebGL context and the shader are made then (this Chrome has no `KHR_parallel_shader_compile`; where a browser has it, the band is drawn from the first frame its program is there and the press is not held) |
| A later sweep | 9 to 13 ms of script when it starts |
| After it | the sweep asks for no frame, runs no animation, leaves no canvas, attribute or `inert` behind |
