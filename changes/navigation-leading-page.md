---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `NavigationStack(leading:leadingOpen:)`: a page before the first tab on Android, as Instagram's camera before its Home. A swipe towards the start
  on the first tab uncovers it as the pager's first page, following the finger, and a fling or the half way settles it; Back or a swipe towards the
  end returns to the first tab; the tab bar fades with the first tab and is not drawn over it. `leadingOpen` turns true only once the page rests in
  front (never while it is peeked at, so a camera there starts only then) and the app sets it to open or close the page. With a leading page the
  first tab's swipe towards the start no longer reaches the shell's drawer, which its menu button opens. The web draws no leading page.
