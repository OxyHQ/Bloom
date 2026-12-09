---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- BloomUI's `HeartBurst(trigger:)` (MediaParts): the heart a double tap on a video likes it with. It bursts in past its size and
  settles, holds, then rises and fades, each time `trigger` takes a new count: three keyframe tracks (scale, opacity, rise) on the
  compositor, invisible between bursts, with no touches and hidden from assistive technology.
