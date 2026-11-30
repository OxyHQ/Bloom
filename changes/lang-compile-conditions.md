---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- Swift's compile-time conditionals: `#if DEBUG`, `#if os(web)`, `#if os(iOS)`, `#if os(Android)`,
  `#elseif`, `#else` and `#endif`, with `!`, `&&`, `||` and parentheses (spec section 2).
  - They go around imports, items, members, statements, a builder's children and a chain's
    modifiers.
  - A build keeps the branch its conditions select. An import in a dropped branch is never
    read, and a branch makes no scope.
  - The platform is Metro's bundle platform, Jest's `haste.defaultPlatform` or
    `bloomc build --platform`. `DEBUG` is Metro's `dev`, or true in a Jest run unless the
    transformer says `debug: false`. Both are in each adapter's cache key.
  - `bloom check` and the editor check a file once per platform it tests, and both ways for
    `DEBUG`, reporting each finding once.
  - B0111 reports a malformed conditional; `os(ios)` warns, with `os(iOS)` as the fix-it. B0112
    reports an `os(…)` test in a compile that names no platform.
  - The formatter keeps every branch, and imports inside a conditional keep their order.
  - The TextMate, tree-sitter, highlight.js and Prism grammars highlight each directive.
