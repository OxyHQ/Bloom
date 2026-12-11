---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `import lazy { PostInsightsSheet } from "Insights"`: a view of another module, named by its module (as `import Insights` names it), is
  imported lazily from the file that declares it public, as a lazy import of a sibling file is; a name the module does not declare public
  is B0611. A root's sheets and dialogs leave the first page's chunk on the web; Kotlin and Swift draw them at once, as every lazy view.
