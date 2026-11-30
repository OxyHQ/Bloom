---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- A view's member `func` that writes the view's state only inside a closure
  (`func save() { Task { status = "saved" } }`) stays in the view. It was hoisted to module scope
  as a handler reading nothing of its view, where the state's setter does not exist, so the write
  threw inside the task and was lost: the view never changed.
