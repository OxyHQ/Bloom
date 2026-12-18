---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
---

- The spec's `modifierPlatforms`: the modifiers that mean something on some platforms only (`cursor` and the `document*`
  modifiers are the web's), accepted and drawing nothing elsewhere by design, each shown in its docs as `Platforms:`.
  Every other modifier is drawn on every platform, which `scripts/check-modifier-coverage.mjs` holds with an allowlist
  of the gaps and their owners.
