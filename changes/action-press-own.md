---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- An `Action`'s press on the web is its own: it no longer reaches a pressable around it, so liking, reposting or sharing a post in a feed no longer also opens the post (the row's `.onPress`), as on Android.
