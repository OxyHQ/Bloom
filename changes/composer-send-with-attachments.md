---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- A `Composer` holding files (`attachments`) with an empty draft draws send, not the microphone or the app's empty action, and send is enabled: the standalone bar takes `hasAttachments` from the option, in the pill and in the chat layout, on Kotlin and the DOM (removing the last file brings the microphone back). The iOS emitter reports `attachments` as before and passes `false`.
