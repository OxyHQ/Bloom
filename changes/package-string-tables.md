---
package: '@oxy.so/bloom-language'
bump: minor
section: Fixed
---

- A package's own strings are its own: `String(localized:)` and `Text("key")` in a package with catalogs look the key up under the package's name first (`OxyServices::notifications.title`), and a build keeps a dependency's entry under its name wherever the app's (or a nearer package's) entry of the same key replaced it, in every locale the package has it. An app's "Activity" no longer shows as the account package's "Notifications"; an app that means to replace a package's string writes it under the package's name. Web, Android and iOS read the key alone where the package has no entry under its name.
