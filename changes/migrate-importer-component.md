---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Performance
---

- `bloom migrate --write` draws a migrated view in a TS module through a component of that module
  (`const PostItemView = (props) => toElement(PostItem(props))`, drawn as `<PostItemView … />`),
  never an inline `toElement(PostItem({ … }))` in a render: the React Compiler read that call as
  one that may mutate what it is given and skipped a component whose manual memo read the same
  value (Mention's PostItem ran 36 more hooks a feed row). An inline call an earlier `--write`
  left is redrawn the same way; a view bound inside a function is still called where it is.
