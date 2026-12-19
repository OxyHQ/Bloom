---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
existing: unchanged
---

- Android: a call takes the declaration its file sees. A name two modules declare as different kinds (an app's data
  `NotificationRow(id:kind:…)` beside NotificationCenter's internal row view `NotificationRow(item:unread:onAction:)`) took the
  view's parameters in every file once any file imported NotificationCenter, and kotlinc refused the call ("Mixing named and
  positional arguments"). Now a file's own module's declaration wins, else the one public declaration of a module it imports; another
  module's `internal` or `private` view or struct never takes part, for views and structs of one kind too.
