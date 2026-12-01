---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- The DOM renderer draws a shell view (`AppLayout { content }`, ADR 0004): `mountShell(Shell,
  Page, root)` builds the shell with the page as its content and mounts the page as a screen of the
  panel that holds it. The frame is Bloom's `AppShell` on the web: framed from `md` with the
  gutter around it, the envelope of the eligible panels centred; each panel's width, `hideBelow`,
  `sticky`, appearance and chrome, and the page's `.expandedPanel`, are written as container
  queries on the shell's width. A solid panel is Bloom's framed `ContentPanel`: its material baked
  in the flow, the viewport mask that rounds what scrolls past its corners, and its edge; the page
  in it reads the panel's fill (its header's scroll edge and controls). The panel's `.footer`
  sticks along the page's bottom, the content clearing it, and the shell owns the document's
  scrollbar. Measured on the bench's FeedShell with Insights (the main panel expanded) and Titled
  (the context column beside it): 0 pixels differ from the React path (±6 per channel) at 412, 1024
  and 1280 wide, light and dark, at rest and scrolled; Back by Tab+Enter and by press.
- In a shell's panel a page's `.surfaceFill` paint is the panel's fill (`--bloom-surface`, else the
  page's background), as React's `useSurfaceFill()`; a screen's footer, sticky over the content,
  filters its material's backdrop live, as Bloom's web does.
