---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `web.security` takes three more keys. `webAssembly: true` adds `'wasm-unsafe-eval'` to the pages' `script-src`, so a page that compiles an engine shipped as wasm (Allo's, in Mention's chats) runs it while JavaScript's `eval` still never does. `trustedTypes: true` adds `require-trusted-types-for 'script'` and `trusted-types bloom-structured-data`: the DOM runtime writes no markup from strings and makes one policy, for JSON-LD, which passes only JSON. `embeds` lists the addresses other sites may frame (`/embed/[id]`, written as the file routes are): their pages say `frame-ancestors *` and send no `X-Frame-Options`, every other page stays unframable. `bloom check` names a mistake in any of them (B0811).
