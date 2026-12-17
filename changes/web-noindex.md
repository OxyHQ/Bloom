---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
opt-in: "`web.noindex` in `bloom.json`"
---

- `web.noindex` (`bloom.json`): the addresses, in file-route syntax, whose page the app keeps out of search results
  (`["/[...rest]"]`: every page but `/`, as a mail client's private screens beside its public home page). The Worker `bloom build web`
  writes answers a page there with `X-Robots-Tag: noindex, follow` (a 404 stays `noindex`; the build's files are untouched) where
  it writes the page's headers; a document origin's answer says its own. A wrong address is B0811. An app that names none is
  served as before.
