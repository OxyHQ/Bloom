---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- DOM: the chat shell's page frame (the pinned card's `::before` and its veil) takes its gap, radius and fill from the shell's own state in every host, not only in the document: no gap and no curve while a narrow window's drawer is shut, the card slid aside while it is open (square and the page's own fill for a flat reveal, Mention's), the card beside the docked sidebar from 768. In a bounded window (`app-shell-bounded`, the compact page of `AppShell(drawer: .reveal)`) the page kept the 12 px default and no curve, which drew a band of the window's colour above its toolbar and below its tab bar.
