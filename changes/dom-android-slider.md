---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `Slider(value, title)` is drawn on the DOM and on Android, as Bloom's `slider/Slider.tsx` draws it: the title over a 32 tall track, a 6 rail in the surface colour with the accent's fill to the thumb, a 20 thumb with its dot, and the value in a chip over the thumb (`.showsValue(false)` hides it). `.bounds(min, max)`, `.step`, `.keyboardStep`, `.size`, `.tint`, `.thickness`, `.thumbSize`, `.fillTint`, `.trackTint`, `.thumbTint`, `.disabled`, `.label`, `.valueFormat { v in … }` (the chip's and a screen reader's words) and `.onCommit { v in … }` (where a drag comes to rest; a key and TalkBack's adjustment commit at once). On the web the thumb is a `slider` the arrow keys, Page Up/Down, Home and End move; on Android a tap sets it, a horizontal drag moves it (a vertical swipe still scrolls) and TalkBack reads its range and value. A web or Android build that used it was refused (B0960); `RangeSlider` still is.
