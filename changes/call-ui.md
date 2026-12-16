---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
opt-in: 'import CallUI'
---

- BloomUI's `CallUI` (`ui/Sources/CallUI`, docs/call-ui.mdx), ported from the original Bloom's call family: `CallScreen`
  (a voice call on a dark stage: the avatar over a halo that follows the voice heard, the name, the status line with its timer, and
  mute, the loudspeaker and the end as Bloom Buttons), `CallMinimisedPill`, and `CallDock` with `CallDockPill`, which keep a minimised
  call above the bottom toolbar (`BottomBar(…).accessory { CallDockPill() }`), its presses the call's own.
