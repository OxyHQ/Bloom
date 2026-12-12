---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `Mutation(reconcile:, rollback:)`: an item the client draws before the server has it (`optimistic:`, a post just written under a
  client's id) is replaced by the server's answer when the call succeeds (`reconcile: { cache, output, input in … }`, in the same
  turn as the call's end), and a failed call leaves what `rollback: { cache, error, input in … }` says (the item kept, marked to
  retry) instead of restoring every key it wrote, so an optimistic item never silently vanishes. Without them a mutation is as
  before.
