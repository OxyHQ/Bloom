---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
opt-in: 'import HomeSearch'
---

- BloomUI's `HomeSearch` (`import HomeSearch`), the housing search ported from the kit's components in `.bloom` on Bloom's bases
  (Button, Card, Chip, Badge, Tabs, Segmented, Grid, ListItem, TextField, Popover), so the web, Android and iOS draw one source:
  `HomeSearchBar(segments:activeSegment:onSearch:searchLabel:query:onQueryChange:panel:dismissible:)` (the 66 tall pill of
  segments, 1 by 32 separators that hide beside a filled segment, the accent search button that widens to its word while a segment
  is open, and the open segment's panel in Bloom's popover 12 under the bar, at its start, centre or end), `homeSearchSegments(mode,
  values:)` (rent, buy, stays and swap), `SearchModeTabs(value:modes:labels:style:)`, `PropertyTypePicker(value:)` (a search's
  eight kinds as toggle tiles, at least 96 by 92, up to four to a row), `PropertyTypeSelector(value:error:)` (a listing's nine, one
  chosen, at least 112 tall), `SavedSearchCard(title:criteria:newCount:alertFrequency:onPress:onEdit:onDelete:)`,
  `StaySearchCompact`, `StaySearchStep`, `StaySearchPanel` and `DestinationSuggestions(items:onSelect:heading:)` (a listbox whose
  arrows step over disabled rows, Return choosing on the web).
