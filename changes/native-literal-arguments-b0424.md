---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- B0424: in a package that builds for Android or iOS, an argument their backends read as written (a node's options record, such as `AiChatShell(content, { … })`, `Sparkline(values, { … })` or `AgentAvatar({ … })`; a gradient's `colors:`; a dialog's `.buttons([…])`, a phone input's `.countries([…])`, a date picker's or a video's `.labels({ … })`) given as a value is an error on every platform `bloom check` checks, the web's too. It failed only the app's Android build before, so a push that passed `bloom check --platform web` broke the APK. A package that builds for the web alone takes the value.
