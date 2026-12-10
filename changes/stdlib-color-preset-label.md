---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `colorPresetLabel(_:)` (`ColorPresets.bloom`): a preset's name as people read it, for a colour picker's rows: the registry's `displayName` ("Amethyst + Ochre + Emerald" for `amethyst-current`, "Slate" for `gray`), or the app's own word where its catalogs have `colorPreset.<name>`. An app no longer keeps its own copy of the registry's names.
