---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- Swift's nested key paths: `\.author.name` and `\Post.editor?.handle`.
  - `?.` reads through an optional and makes the value optional (`KeyPath<Post, String?>`). Writing `.` through an optional, or `?.` through a value, is B0201, with the fix-it.
  - A nested key path is writable (`WritableKeyPath`) when every segment is a struct's stored `var`. Otherwise B0403 names the segment that is not. A write through a `none` changes nothing.
- Key paths as functions (Swift's SE-0249): `posts.map(\.author.name)` and `\.title` where a `(S) -> V` is expected.
- On TS, a key path literal reads as its chain (`post.author?.name`). A key path value is read through `$keyPath` and written through `$keyPathSet`, which rebuilds each level it crosses. A one-field key path is still its field's name, and a nested one is its fields' names.
- **AST:** `ExprKind::KeyPath.chained`. **CheckResult:** `key_path_fns`.
