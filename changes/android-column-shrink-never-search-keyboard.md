---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Android: `.shrink(.never)` in a column is nothing, as CSS's `flex-shrink: 0` (a Compose column's child already keeps its height). It was a weight, which split the room left with a growing sibling: BloomUI's Sidebar in a drawer (Mention's) gave its fixed top and foot a third of the panel each, its destinations were cut after the sixth (Activity) and its New Post and account floated under them. `.shrink(.normal)` keeps its weight.
- Android: a field that asks for no suggestions (every Search, `.autocorrect(false)`) no longer brings the keyboard back after the person put it away. Its text input interceptor was a new lambda at each composition, and Compose restarts the input session (and shows the keyboard) whenever the interceptor changes: the keyboard leaving, results arriving or a scroll recomposed the field and reopened it. The interceptor is one object; a source rule holds every interceptor of the runtime to that.
