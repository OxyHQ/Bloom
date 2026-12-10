---
package: '@oxy.so/bloom-language'
bump: patch
section: Changed
---

- Panels cast no shadow (glass casts none): a menu's or popover's floating panel, a date picker's and a user card drop their own shadows
  (`--bl-menu-shadow` is gone) and the user card its hairline over the glass's rim. The surfaces that keep one take the spec's elevation
  roles and hairline (`--surface-elevation-s/m/floating`, `--surface-hairline`): a suggestion card, a chat message card, the chat drawer's
  card, a deck's navigation column and a toolbar's title capsule. A guard (`surface-guard.test.ts`) fails on a backdrop filter that is not
  the glass's or the scrim's, and on a literal colour or shadow not on its list of what is left (Phase 2's controls and content colours),
  which only shrinks.
