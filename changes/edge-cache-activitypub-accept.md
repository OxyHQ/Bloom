---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
existing: unchanged
---

- The web Worker answers a request whose `Accept` takes no HTML (an ActivityPub consumer asking
  for `/@user` with `application/activity+json`) from the origin, never from the page it keeps for
  readers: mention.org served its cached profile page where the backend redirects to the actor.
