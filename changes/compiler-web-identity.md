---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- The web build writes the whole favicon set from `App(icon:)`: `favicon.ico` (16, 32 and 48), `icons/icon-{32,192,512}.png`, `apple-touch-icon.png` (180) and, when `adaptiveIcon:` has a background, a maskable `icons/maskable-512.png` made of its layers (the adaptive icon's safe zone enlarged to a maskable icon's); the manifest lists the 192 and 512 icons Chrome asks of an installable app, and the page links them. The pictures are scaled by the code that scales Android's launcher icons (`bloom_android_res::Raster`, now also laying one layer over another and scaling up bilinearly), not a second image pipeline.
- `App(title:socialImage:socialImageAlt:)` are new fields: the page's title where it says more than the app's name, and the link preview's picture (copied as it is, with its size and type in the head, `twitter:card` `summary_large_image`). The head also carries `application-name`, `mobile-web-app-capable`, `apple-mobile-web-app-capable` and `apple-mobile-web-app-title`.
- `bloom dev web` serves the same head, manifest, icons and `public/` as the build; it used to serve a bare page, so a development page had no favicon and a 404 for its manifest. See [the web build's head and site files](../docs/web-site.md).
