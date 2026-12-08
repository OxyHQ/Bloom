---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Fixed
---

- A build registers the string catalogs of every package the app depends on by `path:`, not only the
  app's own `locales/` or `Resources/Localizable`: a dependency's screens (oxy's sign-in dialog) show
  their translations instead of falling back to English. The catalogs are merged by locale and key on
  the web, Android and iOS; the app's entry wins over a dependency's, and a nearer dependency's over a
  farther one's. `bloom dev web` rebuilds the page when a dependency's catalog changes. The iOS project
  now carries the catalogs (`App/bloom-localizable-<locale>.json`) and registers them at launch, as the
  Android project does.
