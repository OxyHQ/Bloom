---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
existing: changed
approved: 'The owner requested that decorating the app root preserve its theme on the whole page, across apps.'
---

- The page background and browser chrome follow the root view's palette and light
  or dark mode even when an overlay or underlay wraps it. Colours chosen by the
  decorative layers stay local.
