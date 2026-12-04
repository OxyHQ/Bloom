---
package: '@oxy.so/bloom'
bump: minor
section: Added
---

- Expose the existing surface, button and control paint functions to Bloom's DOM renderer through `@oxy.so/bloom/dom-paints`. Reading the active theme no longer loads the font provider.

- A settings page can register actions in the header through `@oxy.so/bloom/settings-modal/page-actions` without loading the dialog and other settings pages.
