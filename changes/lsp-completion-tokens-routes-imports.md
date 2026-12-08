---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `bloom lsp` completes a modifier's or a stack's token after `.` (`.padding(.md)`, `.foregroundStyle(.muted)`,
  `.frame(maxWidth: .full)`, `VStack(alignment: .leading, spacing: .sm)`) in the set's order with the token each compiles
  to, the glyphs where an icon goes (`Icon(.heart)`, `.icon(…)`, `icon: "home"`), a `Routable` enum's cases with their
  values as snippet placeholders (`Route.p(id: ▢)`, the file routes' generated enum too), the public names of the
  package's other modules with the `import` they need, the package's pictures in `Image("…")` and its string keys in
  `String(localized: "…")`. Lowered names (`Type$method`) are no longer offered.
- The VS Code extension inserts the server's snippets and the edits a completion brings (an `import`), and shows its
  documentation and order.
