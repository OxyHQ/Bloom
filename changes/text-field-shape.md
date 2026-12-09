---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `TextField(…).shape(.pill)` and `SecureField(…).shape(.pill)`: the shell's corners are half its height (the kit's `radius={999}`, oxy's sign-in fields); `.rounded` is the field's own 12. With `.frame(height:)` the shell is that tall. Web, Android, iOS.
