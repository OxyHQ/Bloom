---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- iOS: `Viewport.shared.tv`, as Viewport.bloom has it: Apple TV (tvOS) is a TV, an iPhone, an iPad and a Mac are not. oxy's device sign-in reads it, and stopped Gemies' iOS build.
