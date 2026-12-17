---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
opt-in: "`cleartextHosts:` in `App(…)` / `bloom.json`'s `app`"
---

- `cleartextHosts: ["localhost", "127.0.0.1"]` (`App(…)` and `bloom.json`'s `app`): the hosts an app talks plain `http://` to, a
  server on the device or the person's network (a local model's Ollama). Android permits cleartext for those hosts alone, in the
  network security config the build writes (`res/xml/bloom_network_security.xml`); iOS allows local networking and makes each other
  named host an App Transport Security exception. A host with a scheme, a port or capitals is B0811. An app that names none stays
  `https` only, as before.
