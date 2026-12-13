---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- Android TV: a `Menu`'s control is its trigger's Button, the one focus stop that opens it and wears the Button's focus look; the box
  around it no longer takes the focus first, unmarked.
- Android TV: the TV player's actions row has Audio when the stream has two or more audio tracks (their languages, from media3), a menu
  that chooses one; `.labels({ audio })` names it (also accepted on the web and iOS, which draw no Audio menu yet).
