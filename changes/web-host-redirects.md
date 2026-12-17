---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
opt-in: "`hostRedirects:` in `bloom.json`'s `web`"
---

- `web.hostRedirects` (`{ "www.gemies.ai": "gemies.ai" }`): a host the app's Worker answers only with a permanent redirect to another
  host, the path and the query kept (301; 308 for a method other than GET and HEAD), before anything else is asked, with the security
  headers under `web.security`. An app drops the hand-written Worker it kept for `www`. A host with a scheme, a port, a path or capitals,
  one that sends to itself and a chain are B0811.
