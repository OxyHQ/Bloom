---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- AppShell's overlay drawer is a layer of a ZStack over the page, there only while it is open, the sidebar at the leading edge by `.layerAlignment(x: 0, y: 0)`: no `.position` or `.zIndex` places it by a number (the B0508 warnings every app that uses AppShell saw), and a reveal drawer's shell draws no ZStack.
