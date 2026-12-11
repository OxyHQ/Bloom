---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Performance
---

- A web page no longer carries a copy of React: the paint engine (`paint-engine.generated.js`) held one, with the React kit's
  contexts, which nothing of the DOM read (10.7 KB minified, 4 KB compressed off every page, Gemies' and Mention's). A build that
  bundles a copy of React from anywhere now fails, as one that imports it did.
- A page asks for other screens once its first screen has settled: its pictures in and no file come in for a second (its data,
  often several answers one after another), not only its pictures.
