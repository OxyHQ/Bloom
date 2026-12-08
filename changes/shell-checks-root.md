---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- The shell's browser checks run from the new layout (`ui/checks/run-ci.sh` finds the repository's root), and the Deck check reads the main page's scroll place from the document where the window scrolls it (the compact layout, the Deck off).
