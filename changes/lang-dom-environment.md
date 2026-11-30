---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- The DOM renderer has the environment (spec §7.4). A view builds what it holds before its
  chain's modifiers run, so bloomc builds what a chain holds under `$provide` when that chain
  sets a value: `.environment(key, v)`, `.controlSize`, `.buttonStyle`, or a `.disabled` that
  the view hands down (a stack's or a view's; a control keeps its own, as render.tsx
  `handsDownDisabled` does). The node itself does not take the value, as on the React path.
  - `@Environment(\.k)` is `$env(key)`, a getter: a value set from state reaches only what
    reads it, including a branch or a row drawn again later.
  - `EnvironmentKey(…)` in a DOM module is the DOM runtime's `defineEnvironment`. Keys match
    by name, so a key from either runtime is the same key.
  - A control inside takes a built-in value as if its chain named it first, so its own
    `.disabled`, `.size` or `.style` wins. The kinds that take each value are generated from
    `ENVIRONMENT_TAKERS` (`takers` in `tokens.generated.ts`).
  - What a chain holds is every view slot: a view, a list of views, an optional one (a getter,
    drawn under the values again when it changes), through parentheses. A view bound to a name
    in a body (`let label = Label()`) is built where it is placed, as React draws a node.
  - A control's own `.disabled`, `.size` or `.style` reaches it through a padding after a paint.
  - `\.locale` is still B0960.
- On the DOM, a disabled `Button` or `Toggle` draws Bloom's own disabled paint and no longer
  fades as a whole: the button's palette, and the switch's track and thumb at the one fade. A
  disabled stack, text or view only stops taking presses. On the React path, neither fades.
- The bench's new `Settings/Environment` screen has 0 parity differences against the React
  path, in light and dark.
