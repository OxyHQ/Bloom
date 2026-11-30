---
package: '@oxy.so/bloom-language-codemod'
bump: patch
section: Fixed
---

- A Text child expression that draws elements (`{authors.map((a) => <Link …/>)}`,
  `{open ? <Less /> : ' Read more'}`) becomes an element run (`Embed(…)`), not a text run. A
  text run takes a string or a number, so the element was dropped: Mention's collaborative byline
  drew no names and its settings' radio indicators were gone. A Button whose child draws elements
  stays JSX.
- A style length that may not be a number is not carried as points. That covers a default that is
  not one (`width = '100%'`), a `const` of a string, and a prop its props type declares other than
  `number` (`width?: DimensionValue`). `.frame({ width })` dropped a string length, so Mention's
  Vibbr, Homiio and podcast cards lost their full width.
