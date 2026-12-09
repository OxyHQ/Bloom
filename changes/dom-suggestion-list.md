---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `--renderer dom` draws `SuggestionList(kind, rows, options)`, as Android draws it: the app's structs as its rows (a mention's avatar or
  initial, a command's `/`, an emoji itself; the label, the handle beside it, a second line; a heading where `group` changes), the active
  row marked from `activeIndex` (an option or `.activeIndex`) and reported as the pointer rests on a row (`onActiveIndexChange`),
  `onSelectSuggestion(row, index)` on a press, "Searching…" while `loading` and "No results" with `showEmpty` (`loadingLabel`,
  `emptyLabel`), `maxHeight`, and listbox semantics. A press never takes the focus from the text being typed; inside a `.popover` the
  panel is its surface. Mention's composer shows it over its text for `@mentions` and `#hashtags`.
