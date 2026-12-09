---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- Android plays `.keyframes(track, trigger)` and `.animation(timing, value)` as the DOM does: a track plays its property from
  `from` through each keyframe (its own duration and curve) each time the trigger turns truthy, over the view's own opacity;
  a timing transitions the view's opacity and, with a value, the size a change of that value gives it, the content laid out
  in the size it shows. An app that imports `Animation` links the module and its `bloomMotion` (none plays while the
  system's animations are off). Gemies' welcome compiles for Android.
