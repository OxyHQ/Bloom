---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- The Kotlin backend draws the sign-in screens' form nodes as Bloom's React Native components draw
  them on Android: `TextField` and `SecureField` (the filled shell, its outline and focus ring,
  invalid and disabled paint; `.contentType()` as the platform's autofill, `.keyboard()`,
  `.inputMode()`, `.autocapitalize()`, `.autocorrect()`, `.submitLabel()` with `.onSubmit`,
  `.autoFocus()`, `.focused()`, `.maxLength()`, `.placeholder()`, `.icon()`, `.trailingIcon()` and
  `.revealable()`), `Field` (label, description, error; its control takes its name and state),
  `Label`, `InputOtp` (one platform input under the boxes, so a paste and the SMS code autofill fill
  them all), `Admonition`, and `Divider` with a label, `.lineStyle()`, `.align()`, `.spacing()`,
  `.tint()` and `.axis()`. `Button(…).loading(busy)` hides the label under the platform's spinner.
- A modifier written as a trailing closure (`.onSubmit { … }`, `.onComplete { code in … }`) is the
  node's action on Kotlin.

