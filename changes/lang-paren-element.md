---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- A parenthesized view where TS takes an element (`control: (Text("…"))`, what `bloom migrate`
  writes for TS's `control: (<Switch …/>)`) crosses as an element (`toElement`) as an unparenthesized
  one does, where React got a raw node ("Objects are not valid as a React child").
