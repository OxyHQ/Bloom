---
package: '@oxy.so/bloom-language'
bump: patch
section: Performance
---

- The web reads the device's locale and time zone once (`currentLocale`, `currentTimeZone`), and again only after the browser's `languagechange` or the page coming back to the front: each call made an `Intl.DateTimeFormat`, and every date a feed row formatted asked, 45 ms of a Mention page's first load on the Pixel.
