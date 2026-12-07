---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `bloom build web --renderer dom` writes the page's head and the site's files from `Package.bloom` instead of a fixed `index.html`: `App(description:lang:themeColor:themeColorDark:url:)` are new fields, and with `displayName:`, `splash:` and `icon:` they give `<html lang>`, the title, `description`, a `theme-color` for each colour scheme (by default the theme's own page background), `manifest.webmanifest`, the icon and touch-icon links, `favicon.ico` (the icon's PNG in an ICO), the canonical address and Open Graph and Twitter's basics. A `public/` folder at the package's root is copied into the build as it is (`robots.txt`, `.well-known/`, an app's own `sw.js`); no service worker is written unless the app brings one. See [the web build's head and site files](../docs/web-site.md).
- The test server (`bloom run web`) serves every file of the build by its path, folders included, and answers an address with a file extension that no file answers (`/sw.js`, `/favicon.ico`, `/manifest.json`) with a real 404 instead of the page.
