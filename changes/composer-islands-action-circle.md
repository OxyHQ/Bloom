---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- The chat islands' action (the voice, send and stop buttons of `PortableMessageAction`, a glass circle `.frame`d to the capsule's height, 52) is a circle of that size on Kotlin in all three states: the glass followed a radius of its size's rung (a rounded square 13 px off the circle at 52). `composer-islands-device.mjs` reads the action's edge in the three states, and a jest test the DOM's 52 circle.
