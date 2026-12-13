---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Performance
---

- Android widgets: a rotation (`rotate:`) parks while the screen is off, its next look WorkManager's least period away, instead of
  waking the device every `rotate:` seconds; the step appends its successor rather than replacing (cancelling) itself, and draws
  nothing with the screen off, so Glance's session ends. Mention's following widget cancelled and re-queued its step every 30 s
  forever, the screen off, and kept a Glance session running beside it.
