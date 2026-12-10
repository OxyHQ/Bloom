---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- On the DOM, a closure that builds a view outside any view (a row's `icon: { _, size in Icon(glyph).size(size) }` built by a plain function, as BloomUI's `SidebarNavItem` takes it) draws the runtime's nodes: it imported the kit's `Icon` beside the runtime's, a duplicate import that stopped the page.
- On the DOM, a `let` in a view's body computed by a closure called where it stands (`let loading: Bool = { if case .loading = load { return true } else { return false } }()`) follows what the closure reads, as one computed by a closure passed to a call does; it was read once, while the view was built.
