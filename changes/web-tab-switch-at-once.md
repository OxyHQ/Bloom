---
package: '@oxy.so/bloom-language'
bump: minor
section: Changed
---

- A tab switch never waits on the DOM. `Tabs`, `Segmented` and the tab bar mark a press in the frame after it and give the app the choice once that mark is painted (`choice.ts`): building the tab, reading its data or writing the address no longer holds the selection back. The control shows the app's value again as soon as the app writes one, or a second after a press the app does not take.
- `TabContent` switches at once: the tab chosen is in place in the flush that chose it (its skeleton the first time, the page it left after) and then fades in from its side; the tab leaving no longer fades out first (90 ms before every switch).
- `TabContent(of: value)` with a value that is no route (`TabContent(of: feed) { key in … }`) keeps each of a screen's own tabs once drawn, as route tabs are kept: drawn again with another value it shows that tab's kept page, nothing built or read again. On the DOM a region drawn again with the same node keeps it in place.
