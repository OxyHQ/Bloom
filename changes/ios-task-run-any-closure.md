---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
existing: unchanged
opt-in: '`Task.run { … }` on iOS'
---

- iOS: `Task.run { signal in … }` takes any closure, as on the web and Android, including one that calls a callback its own caller was
  given (Gemies' `VoiceClock.after`). Xcode's Swift refused it ("passing closure as a 'sending' parameter risks causing data races")
  while `work` was `sending`; it now crosses into the task in an unchecked box and still runs on the actor it was made on.
