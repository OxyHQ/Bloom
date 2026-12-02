---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- A TS type read in a file and through a `.bloom` module it imports is one type when one of
  its fields is an intersection (`threadItems: Array<DraftBox & { id: string; text: string }>`).
  The intersection and its inline member shared a name and a path, so an importer took the
  2-field member for the 16-field element, and `Draft` was "expected `Draft`, found `Draft`".
