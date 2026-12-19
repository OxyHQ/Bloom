---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
existing: changed
approved: 'coordinator, 2026-12-20: tel/sms must open the system app, as the original'
---

- Android: `Browser.open(url)` hands a URL that is no web page to the system app that takes it, as React Native's
  `Linking.openURL`: `tel:` to the dialer (`ACTION_DIAL`, never a call, so no permission), `sms:`, `smsto:`, `mms:`, `mmsto:` and
  `mailto:` to the app that writes it (`ACTION_SENDTO`), any other scheme to the app that views it. Before, every URL went to a
  Custom Tab, which cannot dial. A web page still opens in the Custom Tab. `Browser.canOpen` asks with the same intents.
