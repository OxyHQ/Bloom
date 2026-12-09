---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- A button that is a link: `Button(…).link(href)` draws on the DOM as the button on a real `<a href>`
  (`LinkButton`: the address on hover, a new tab on a middle click, Tab and Enter; `none` is a button
  again), where it was B0960, and `.linkTone(.primary | .secondary | .text)` draws on the DOM: a plain
  button as Bloom's link action (no container, its views 4 apart, the tone's ink with no fill, the label
  underlined under a pointer). On Android a button's and a text's `.link(href)` reach the runtime (a tap
  opens it with the platform's opener; a text is the primary ink, underlined), a plain link button has no
  container, and `Button(Icon(.link), Text(site))` lays its views in one row instead of failing to
  compile.
