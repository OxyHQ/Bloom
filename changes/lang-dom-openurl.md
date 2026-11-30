---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `@oxy.so/bloom-language/dom` exports `openURLAction`, `@Environment(\.openURL)` without React. It
  opens a link as the React path does on the web (react-native-web's `Linking.openURL`): resolved
  against the page, `tel:` in the window, any other link in a new tab (`noopener`). The completion
  runs after the call and is told `false` only for a link that is not a URL.
