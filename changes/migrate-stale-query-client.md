---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- `bloomc migrate` marks a `queryClient` call it has no form for (`setQueryData`, `invalidateQueries({
  predicate })`…) in a file whose `useQuery` it makes Bloom's `@Query` with a `// bloom: review` note
  (the file is "needs review", never a clean migration): the call still acts on TanStack's cache, where
  nothing reads any more, so a list would not refresh (Mention's G12). Its draft's `.count` of a TS value
  it could not type (B0601) is respelled `.length` as before, and a narrowed JSON member is typed through
  `JSONValue` first.
