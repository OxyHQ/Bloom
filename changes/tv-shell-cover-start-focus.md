---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
existing: changed
approved: 'the owner, 2026-12-31: a TV app started with nothing focused, so the D-pad seemed dead until a key had found a view'
---

- `TVShell`: the app starts with the focus on the page's default view again (a hero's Play). `TVShell(cover:)` asked the page's
  section itself for the focus, which undid the section's default focus at start; it now asks a box around the section, and only
  when a cover that was drawn goes away.
