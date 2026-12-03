---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- A TS component's one-line builder holding a value whose TS type Bloom cannot read
  (`DropdownMenuRadioItem(value: lane.id) { lane.name }`, with `lane` from a hook whose return TS
  infers) is the component's children as given, as JSX's `{lane.name}` is. It was drawn as a node,
  and a string there drew nothing, with no error or warning.
