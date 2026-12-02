---
package: '@oxy.so/bloom-language'
bump: minor
section: Changed
---

- A view that takes presses (`.onPress`, `.onLongPress`) on the web, under either renderer:
  - **A button only while it holds no control of its own.** It is `role="button"` when nothing
    focusable is inside it. A row that holds its own buttons (a post with like and reply) gets no
    role, because ARIA makes a button's children presentational and would hide them from assistive
    technology. The role follows the subtree as it changes. On React it is the element's attribute,
    so the element stays a `div` (react-native-web would draw `role: 'button'` given as a prop as a
    `<button>`).
  - **Bloom's focus ring on keyboard focus only** (`:focus-visible`: 2px of `--ring`, 2px out), as
    Bloom's Button draws it. The React path showed the browser's outline. Nothing changes on hover
    or after a click.
  - **The keys react-native-web's Pressable takes**, now on the DOM too: Enter, and Space on a
    button (its keydown kept from scrolling the page), each pressing on its keyup.
- The focusable-control selector and the role rule are one module, `dom/press-role.ts`, which both
  renderers use.
