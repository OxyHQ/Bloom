---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
opt-in: 'CallScreen(avatarView:color:onOutputMutedChange:muteDisabled:…)'
---

- BloomUI's `CallScreen` takes the callee's own look: `avatarView`, their avatar as the app draws it elsewhere (a gemie's face), in
  place of `Avatar`, and `color` (`#rrggbb`), which seeds the stage's roles, its halo and controls. It can mute the call's sound
  (`outputMuted`, `onOutputMutedChange`: a control after the loudspeaker), and a control the call cannot use now stays in its place
  disabled (`muteDisabled`, `speakerDisabled`, `outputMuteDisabled`, `endDisabled`). `CallDock.screenShows()` is whether the
  call's screen is up, so the screen is a full-screen sheet driven by the call's state with no route
  (`.sheet(CallDock.shared.screenShows(), { BottomSheet(CallScreen(…)).sizing(.fullScreen) })`), and `begin`'s `onExpand` is optional.
