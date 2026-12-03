---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- The DOM runtime's `TextField($text, label)`, `SecureField($text, label)` and `Search($text)`:
  Bloom's text field and search without React. The fill, the resting outline and the inset ring
  are painted per surface from Bloom's palette. The input carries react-native-web's attributes
  and keys: Enter submits, then leaves the field. `.placeholder`, `.invalid`, `.disabled`,
  `.editable`, `.size`, `.icon`, `.trailingIcon`, `.prefix`, `.suffix`, a secure field's
  `.revealable()` eye, `.keyboard`, `.inputMode`, `.contentType`, `.submitLabel`, `.onSubmit`,
  `.autocapitalize`, `.autocorrect`, `.maxLength`, `.autoFocus` and `.focused` are drawn, and so is
  a search's clear button (`.onClearText`). Its stylesheet is kept only on a page that draws one.

- A multiline draft uses a native HTML textarea, keeps keyboard focus on a newline and preserves an IME composition while surrounding application state changes.
