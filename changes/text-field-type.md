---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- A `TextField` and a `SecureField` take `.textAlign(…)` and their `.font(…)`s (a size or a ramp step, and a face that keeps the size:
  `.font("24").font(.mono)`) set the words typed and the placeholder, as a `TextEditor`'s do: on the web (the input reads the field's
  size, face and alignment, centred words between equal insets), on Android (`TextField(font =, textAlign =)`) and on iOS (the
  field's own `bloomFont` and `textAlign`; a `TextEditor`'s `.font` too). On iOS a text's `.font(.mono)`, `.font(.display)` and
  `.font(.systemMono)` are a face that keeps the size, as on the web and Android, instead of resetting it to the default.
