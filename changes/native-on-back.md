---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- The Kotlin backend gives `.onBack(action)` the platform's BACK (Android's button and gesture):
  while `action` is set, BACK runs it; `none` leaves BACK to an outer view's `.onBack`, then the
  navigation host's Back, then the activity, which leaves the app. The innermost `.onBack` wins.
  A host that keeps covered screens composed provides the runtime's `LocalBackInFront` as `false`
  for them, so a covered screen does not take BACK from the one in front. In an island, React
  Native's screen still handles BACK, as before. On the native host, the screen's root view's
  `.onBack` is also the header's back arrow; an inner view's (a confirmation box) is only BACK.
