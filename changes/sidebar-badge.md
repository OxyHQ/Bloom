---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
existing: changed
approved: 'The owner requested that the sidebar show the whole activity badge without changing its button.'
---

- Sidebar rows and rail indicators keep the whole notification count visible on
  rounded buttons. Native stacks with `.corner(…).clipped(false)` keep their
  rounded fill without masking their contents.
