---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
existing: changed
approved: 'the owner, 2026-12-14: restore the like animation'
---

- An engagement action that asks for it (`Action(…).popOnActivate().rollCount()`, a post's like) pops and rolls its count again
  when a press turns it on, wherever its bar is built. `ActionBar`'s `.countFormat` and `.showZeroCounts` drew every count where
  the bar was built, which subscribed the view around the bar to the counts: on mention.org a like built the post's row again,
  and its heart was a new one, born liked, that never popped. The counts are drawn untracked now, so a like no longer builds the
  row again either. An action turned off while it pops (an unlike, or a like the server refused and the write rolled back) stops
  at rest. The pop and the roll play on the motion tokens (`--motion-pop`, `--motion-roll`, from `spec.motion`), and never under
  reduced motion, nor for a change no press made (a liked post's first render, a refetch).
