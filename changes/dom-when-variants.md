---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `.when(condition) { v in v.… }` on the DOM: the declarative width condition the shell needs. A breakpoint
  (`.sm` to `.2xl`: the window is at least that wide) is CSS and no script: the variant's values are custom
  properties on the view with a class for each, and the generated stylesheet has one rule per breakpoint and
  property in a media query (`!important`, so it outranks the chain's inline value), in a part a page keeps only when
  it draws a variant and names the breakpoint. The app's own boolean and `.web` hold as the view renders (the values
  are its own styles while they do, a getter is followed); `.native`, `.ios` and `.android` never hold. A variant can
  change `hidden`, `frame`, `padding`, `margin`, the spacings, `flex`, `grow`, `shrink`, `basis`, `align`, `justify`,
  `alignSelf`, `wrap`, `axis`, `position`, `zIndex`, `opacity`, `corner`, `foreground` and `background`;
  `v.hidden(false)` shows a view the chain hid, as the flex box every stack is.
