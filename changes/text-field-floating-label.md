---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `TextField(…).floatingLabel()`, `SecureField(…).floatingLabel()` and `TextEditor(…).floatingLabel()` (the old kit's `FloatingLabelInput`): the label sits in the field where the text starts, 14 in the placeholder's colour, and floats to the top as the hint's 12 caption while the field has focus or text; the field is taller to hold it (25 above the 14 on 16.8 text, 7 under it: 48.8 for a line on the web), no placeholder is drawn and the label names the input. Web, Android, iOS.
