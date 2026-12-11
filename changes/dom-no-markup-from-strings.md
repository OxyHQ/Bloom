---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- The DOM runtime writes no markup from strings: a tab item's icon and the Deck's grip are built with the DOM (`pathSvg`), not `innerHTML`, so a page that requires Trusted Types (`require-trusted-types-for 'script'`) draws them. A guard test fails a runtime source that hands a string to an HTML or code sink (`innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`, `DOMParser`, `createContextualFragment`, `srcdoc`, `eval`, `new Function`).
- Structured data (`.documentStructuredData`) on a page that requires Trusted Types: its JSON-LD goes through the runtime's own policy, `bloom-structured-data`, which passes only what parses as JSON, so the page no longer stops with "requires 'TrustedScript' assignment" (measured in Chrome on a Pixel); what is not JSON is left out.
