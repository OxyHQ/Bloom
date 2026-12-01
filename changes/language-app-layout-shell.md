---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `AppLayout` says more of Bloom's `AppShell`: `.primaryAction(icon, label, action)` takes a handler in the destination's place (a page's own action, chosen by the page in front; on iOS no prominent tab), `.sidebar(Sidebar(...))` is the shell's sidebar (its variant, logo, search, `.secondary()` rows and the rest), `.activeDestination(name)` its selection, `.navFrom()`, `.contentMaxWidth()` (`'none'` no cap), `.reserveBottomBarSpace()` and `.panelAppearance('joined')` the shell's own. `.panels()` takes `false`, `null` and `undefined` for a panel that is not there.
- A `Panel`'s `.resizable([width, setWidth])` is a width the app holds (Bloom's `width` and `onWidthChange`), and `.resizeLabel()` names its divider.
- A `Sidebar`'s `.primaryAction(icon, label, onPress)`: its main command below the rows (Bloom `Sidebar`'s `primaryAction`).
- Tokens: the space `'520'` (a split list's widest, Allo's).
- `AppShellMenuButton()`: Bloom's drawer button for a page that draws its own header, named with `.label()`.
