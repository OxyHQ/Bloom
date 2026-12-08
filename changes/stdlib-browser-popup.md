---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `Browser.open(_:)` and `PopupWindow` (Browser): a URL in a new tab on the web and a Custom Tab (or the browser) on Android; on the web a popup opened synchronously from a press (`PopupWindow.open(name:width:height:)`, centred, `none` when blocked), navigated later (`navigate(to:)`), whose own `postMessage`s and closing arrive in order through `next(cancellation:)` (`PopupEvent.message(origin:data:)`, `.closed` after the messages it posted). Android has no popups (`none`); iOS is not written yet.
