---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- The DOM runtime draws a dialog's declarative chrome as Bloom's web `DialogContent` does:
  `.title` and `.message` over the content (they name and describe the panel), and `.buttons`, a
  row of Bloom's buttons, full width at `lg`, in each colour's recipe (`default` solid accent,
  `cancel` subtle neutral, `destructive` solid danger). An action closes the dialog and runs once
  it has closed, after `.onDismissed`; `shouldCloseOnPress: false` runs at once and keeps it open;
  `initialFocus`, `disabled`, `loading` and `testID` are drawn. Before, `.title` threw at runtime.
  Measured on the bench's new Confirm screen: `verify-confirm.mjs` 76/76 (texts, actions, paints,
  focus, names, behaviour, light and dark), `parity.mjs --open` 0 differences at one level per
  channel.
