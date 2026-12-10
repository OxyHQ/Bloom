---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `Lottie(source)` draws on the web and Android (it was in the spec, drawn nowhere): a Lottie animation, Oxy's stickers, from a URL or
  the JSON itself, filling its box (square unless its frame says). It plays once (`.loop()`: again and again), at `.speed(…)`;
  `.paused(true)` and `.autoplay(false)` hold it; `.fallback(Image(still))` is drawn until the first frame is, where it cannot load and
  under reduced motion (then nothing is loaded); `.label(…)` names it, `.decorative()` hides it.
- It plays only while it is on screen, its screen is in front and the page or app is in the foreground; a held animation draws no frame.
  A source is fetched and parsed once for every `Lottie` of it.
- Web: lottie-web 5.13.0's light SVG player, vendored byte for byte from the devDependency (`runtime/web/src/vendor/lottie_light.min.js`,
  its MIT licence beside it; `bun run vendor:lottie [--check]` copies it) and fetched as a chunk of its own the first time a Lottie comes
  into sight (48 KB gzipped, none in the first load). One IntersectionObserver serves every Lottie; one out of sight for two seconds lets
  its player go and shows its still again; the last 24 decoded animations are kept by source.
- Android: Airbnb's lottie-compose 6.7.1 (a dependency of every app), paused off screen (`onVisibilityChanged`), behind another route and
  in the background; lottie's composition cache keeps each source.
- iOS: draws its fallback, still (lottie-ios is not linked yet).
- `.speed(_:)` is a new modifier; `Lottie` also takes `.autoplay(_:)`.
