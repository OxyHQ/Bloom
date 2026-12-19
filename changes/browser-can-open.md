---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: changed
opt-in: '`Browser.canOpen(url)` and `queries: [.scheme("tel"), .scheme("sms")]`'
---

- `Browser.canOpen(_ url: URL) -> Bool`: whether something on this device opens a URL (React Native's `Linking.canOpenURL`), so
  an app offers a call (`tel:`) or a text (`sms:`) only where one can be made and leaves them out on a tablet with no phone app.
  Android resolves an activity for it (a view; the dialer's `DIAL` for `tel:`, a `SENDTO` for `sms:`, `smsto:`, `mms:`, `mmsto:`
  and `mailto:`), iOS asks `UIApplication.canOpenURL`, and the web says true for `http`, `https` and `mailto`, and for a phone's
  schemes on a phone alone (`navigator.userAgentData.mobile`, else a phone's user agent). The app lists the schemes it asks about
  in `queries:` (`.scheme("tel")`): iOS's `LSApplicationQueriesSchemes`, as before, and now Android's `<queries>` intents too.
- What changes for an app already built: one whose `queries:` lists a `.scheme("x")` now also names a view intent for `x:` in
  Android's `<queries>` (it sees more apps, and asks no permission); an app that lists no scheme is unchanged.
