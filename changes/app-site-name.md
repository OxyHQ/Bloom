---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
opt-in: "`siteName:` in `App(…)` / `bloom.json`'s `app`"
---

- `siteName:` (`App(…)` and `bloom.json`'s `app`): the short name the site goes by where `displayName:` is the app's full name
  (`"Inbosh"` beside `"Inbosh by Oxy"`). The web build writes it as `og:site_name`, `apple-mobile-web-app-title` and the web
  manifest's `short_name`; `application-name` and the manifest's `name` stay `displayName:`. An app that names none writes
  `displayName:` in all of them, as before.
