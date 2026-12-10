---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- A menu (and a select) grows out of its trigger on the web: it sits where the trigger is, its corner on the trigger's matching corner
  (top-trailing for a trigger on the end half of the window, top-leading on the start half), growing towards the window's middle, and up
  from the trigger's bottom only when it does not fit below (`placeFromTrigger`); the morph's first frame is the trigger's rectangle and
  its last the menu's, and closing goes back into the trigger where it is then. It no longer opens under the trigger, where the button
  vanished and the menu appeared elsewhere. A panel whose anchor keeps its presses (a breadcrumb's hover menu) still opens under it.
