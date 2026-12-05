---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- `bloom dev web` served a page that died on `SyntaxError: Identifier 'RiLink' has already been declared` when a file named a
  glyph by token (`let g: Glyph = .link`) and drew the same glyph by its component (`Icon(.link)`): both routes import it
  from the DOM's glyph table, and a bundler forgives a name declared twice where the dev server's ES modules do not. A glyph
  the file imports is now imported once.
- The standard library's native-module bridges (`NativeBloomVideoBridge`, which imports `Embed` from the language's root and
  `codegenNativeComponent` from React Native) bundle and serve on the DOM like React itself: stubs nothing calls.
- The DOM runtime's own TypeScript is erasable (`bloom dev web` serves it through the eraser, which has no parameter
  properties): `agent-avatar-bav.ts` and `video.ts` declare their fields.
- A view whose props all have a default is drawn with `()` without crashing (`Cannot read properties of undefined (reading 'showBorder')`): its function takes `{}` when it is given nothing.
- `deck-drop.ts` declares its fields (no parameter property), and a jest guard (`erasable.test.ts`) fails when any file of the DOM runtime has one: `bloom dev web` serves the runtime through an eraser that has none.
