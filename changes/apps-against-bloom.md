---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Documented
---

- CI checks the apps that build on Bloom (Mention, Gemies, Allo, oxy; each one's `main`, Gemies' app on its `bloom` branch) against
  every pull request and merge group (`scripts/check-apps-against-bloom.sh`, the `apps` job `CI complete` requires), so a Bloom
  change never breaks an app's `main`: one an app must follow keeps its old API beside the new until the app has moved.
