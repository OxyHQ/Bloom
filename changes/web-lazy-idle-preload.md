---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Performance
---

- A web build loads each `import lazy` view once the page is idle, after the route screens (`preloadViews`, not when the person asked to save data): a sheet, a dialog or a settings page leaves the first load and still opens on its content, never its placeholder. A view already drawn or preloaded is not asked for again.
