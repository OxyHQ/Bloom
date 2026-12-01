---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Changed
---

- `bloom migrate`: expo-router's `router.push("/jobs/\(id)")` is the language's checked
  `navigate("/jobs/[id]", id: id)()` (the route pattern found in the app's `app/` tree), `replace`
  adds `replace: true`, and a press that only navigates is `.onPress(navigate(…))`. A query, a
  path that is no string literal, `back` or `canGoBack` keep the TS.
