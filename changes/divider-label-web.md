---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- `Divider(Text("or"))` draws its label on the web: the label sits on the line between two lines, `body-medium` in the secondary
  text colour, 12 from each side, as Android's labelled `Divider` does; the web dropped the label and drew a bare hairline.
