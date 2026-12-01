---
package: '@oxy.so/bloom-language'
bump: patch
section: Changed
---

- `role/NN` on the web is `color-mix(in oklab, role NN%, transparent)`, as Tailwind v4's opacity
  modifier, on both web paths: React's ink sheet (`webInk`, and a paint at an opacity) and the DOM
  renderer's `color()`. Inside a shape it paints the same pixels as before; antialiased edges now
  blend as an app's Tailwind classes do (a Mention badge in dark was 56 px off in sRGB). Kotlin
  applies the opacity as alpha and is unchanged.
