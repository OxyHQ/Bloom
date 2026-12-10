---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `Accordion($open) { AccordionItem(id) { AccordionTrigger(label); AccordionContent { … } } }` is drawn on the DOM (`accordion.ts`) and Android (`Accordion.kt`): a `String` binding opens one section at a time, a `[String]` each on its own; the trigger is a button in a heading with `aria-expanded`/`aria-controls` (TalkBack's expanded or collapsed), the content a labelled region, `inert` while closed; the arrow keys move between triggers on the web; the height opens from its content (a grid row from `0fr` to `1fr` on the web, `expandVertically` on Android) and the chevron turns. Before, a build that used it stopped at B0960.
