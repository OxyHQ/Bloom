---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Changed
---

- `bloom migrate`: a router push or replace whose path has a query (`"/videos?postId=\(id)"`) or that
  uses expo-router's object form (`{ pathname: "/watch/[id]", params: { … } }`, or the labelled
  `pathname:` and `params:`) is the checked `navigate`, with the query or the params as its other
  params (`navigate("/videos", postId: id)()`). A value encoded for the URL (`percentEncoded(x)`)
  is handed on unencoded, because `navigate` encodes it. A fragment keeps the TS.
