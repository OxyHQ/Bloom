---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `TagField` (BloomUI's `TagField` module): tags as removable chips with the caret after them and the vocabulary offered underneath,
  in Bloom's `InputGroup`. A comma commits (a paste of several too), Return commits what is typed or the active suggestion, Backspace
  in an empty caret takes the last tag back, the arrows move through the suggestions; a duplicate is refused in silence and a full
  field (`max`) says so. `TagField(tags: $uris, label: "Redirect URIs", placeholder: "https://example.com/callback")`. One `.bloom`
  source the web and Android draw; its rules are plain functions with their tests.
