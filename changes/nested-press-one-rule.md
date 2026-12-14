---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Changed
existing: changed
approved: 'the owner, 2026-12-14: a control inside a row never triggers the row'
---

- A press on a control inside a pressable row or card (a Button, a Chip, a `.link`, a toggle, a menu's trigger, any view with
  `.onPress` or `.onLongPress`) is the control's on every platform, even while the control is disabled or busy (`.loading`): the
  row's `.onPress`, its `.link`, a `NavigationLink` around it and a list row's press never run for it (a tap, a hold, Enter or
  Space), and the row neither lights nor fades for it. Search's Follow opened the person's profile on the web: Follow is busy
  while its status is read and while a follow is sent, and a busy button and a disabled view were `pointer-events: none`, so the
  tap landed on the row; a control turned off under its own press before the row heard it was no control either. One mechanism a
  platform: the web's `inner-press.ts` decides the press's owner once, as the browser starts dispatching it, and every press asks
  it (a `NavigationLink` around a row now does too, and keeps its link shut); SwiftUI's `NestedPress.swift` keeps a disabled or
  busy Button's tap from the row, keeps a row's pressed look off while a control in it is held, and lets a touch on a control
  through the UIKit press a row with a hold draws over its content. Android's Compose already resolves it; a Robolectric test of
  Search's row now holds it there.
