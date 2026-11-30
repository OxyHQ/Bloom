---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- The DOM renderer's runtime (ADR 0004, the web without React) is published here, at three new
  subpaths:
  - `@oxy.so/bloom-language/dom`: the runtime `bloomc --renderer dom` output imports (signals,
    regions, keyed lists, BloomUI's nodes and modifiers, each its own export);
  - `@oxy.so/bloom-language/dom/glyphs`: Bloom's glyphs, one export each, apart so a page that
    draws one carries only it where the bundler does not tree-shake (Metro);
  - `@oxy.so/bloom-language/dom/react`: `BloomDomHost`, the TEMPORARY interop host that mounts a
    DOM view inside a React tree. It is the runtime's one module that imports React.

  They are another renderer's names, not the language's, so the codemod's table, the compiler's
  language modules and `entries.generated.json` do not list them. At the clean cut this package
  becomes `@oxy.so/bloom`, React-free on every platform.
