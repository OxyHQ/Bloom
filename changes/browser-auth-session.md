---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
opt-in: 'Browser.openAuthSession(_:returningTo:cancellation:)'
---

- `Browser.openAuthSession(_ url:, returningTo:)`: a provider's sign-in (an OAuth consent, a connector's account) in the platform's
  sign-in browser, a Custom Tab on Android, `ASWebAuthenticationSession` on iOS and a popup on the web, answering the address the
  provider sends the person back to (`URL?`, none when they close it) to the screen that asked (Expo's `openAuthSessionAsync`). The
  return is never opened as a deep link, so no screen is pushed and the app stays where it was (Gemies' reconnect from Settings came
  back to the connectors store). An address is the session's when it has `returningTo`'s scheme and place, whatever its query.
