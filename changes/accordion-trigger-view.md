---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
existing: unchanged
---

- `AccordionTrigger(view)`: a heading titled by a view (a glyph beside its words) is drawn as the view on the web, Android and
  iOS, as the nodes page says. The DOM wrote the element as text (`[object HTMLDivElement]`) and Kotlin's `AccordionTrigger`
  took only a `String`, so an app with a view title failed to compile for Android. A string title is drawn as before.
