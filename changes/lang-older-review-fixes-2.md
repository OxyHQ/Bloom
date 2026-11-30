---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- More fixes for Devin's findings on the older language PRs:
  - A keyed `switch` (`prefs[key]`, `{ [key]: value }`) keeps each arm's own lowering where an arm
    packs a value into an existential (`featured: post` for an `any Titled` field), or where the
    key is read through a computed property: one keyed value carried the last arm's packing.
  - Adding an overload beside a declaration changes the interface its importers see, so an
    incremental build rechecks them (a cached importer kept importing the unmangled name).
  - A persisted `@Model`'s first insert or delete of a launch reads the stored index first, where
    it replaced it with its own ids; a `@Source`'s pages are listed in the model's index too.
  - A `secure` storage secret removed and set again at once keeps its new value, where the
    keystore's pending delete erased it.
