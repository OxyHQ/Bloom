---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- Grouped settings rows on the web keep the leading view, trailing value, navigation chevron and accessible name. Title and description can wrap independently. A wrapping control only activates when pressed.
- Existing TSX callers using `toElement(View(props))` keep the React host when their view switches to Metro's DOM renderer.
