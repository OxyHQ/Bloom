---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Breaking
existing: changed
approved: 'the owner, 2026-12-14: one bottom toolbar API; the old alias goes once apps moved'
---

- `.replacesBottomBar(…)` is removed: a screen says what it asks of the app's bottom toolbar with `.bottomToolbar(mode)` (`.hidden`,
  `.docked`, `.reply(…)`…) or its own bar's options (`.bottomToolbar(view, { tabs: true })` keeps the tabs under it). A screen that
  still writes it no longer compiles. Mention, Gemies and Allo moved first; no app writes it.
