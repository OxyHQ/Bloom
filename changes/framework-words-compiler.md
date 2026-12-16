---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Changed
existing: changed
approved: 'the owner (Nate), CTO-78, 2026-12-16: a language picked in an app must show the whole interface in it, so the framework's own names follow the language in every app'
---

- Bloom's own words (`runtime/assets/strings.json`, registered under `bloom.` in every language an app ships) grow from 22 to 50, and
  the web, Android and SwiftUI runtimes and BloomUI's sidebar read them, so a text field's reveal and clear buttons, a search's
  name, a toast's close and the sidebar's names are in the app's language rather than English (see the language's changelog).
