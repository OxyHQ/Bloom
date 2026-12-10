---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- A function that draws a view keeps what it built when a value it is given changes, on the web: a module function that returns a view (a live view function: `NavigationStack`, `IllustrationView`, an app's `func chip(_ label: String) -> View`) takes its data as getters or values (`Value<T>`), read where its body uses them (`$v(tabs)`), and a view hands it each reactive argument as a getter (`$r(() => …)`) inside the call's region, so the region is built again only for what the body reads as it builds (an `if`, a `let`), never for what a node, a modifier or a closure reads. `NavigationStack` hands its stack functions that read its tabs, sheets and action, and the stack reads each tab's title, badge, picture and route where the bar draws them (a change of their shape draws the bar alone again): Gemies' Activity dot and a change of language no longer build the stack again, with its screens, a composer's text, the scroll places and the kept tabs. A closure, a view, a binding and a namespace stay as they are; an extern module's binding takes plain values.
