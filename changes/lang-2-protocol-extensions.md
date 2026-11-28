---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- Swift's protocol extensions: `extension Titled { func shout() -> String { title.uppercased() } }` gives the member to every conforming type. Its body reads the protocol's requirements on `self`, implicitly.
  - It is statically dispatched over the conforming type, `Titled$shout<Self: Titled>`: `post.shout()` is `Titled$shout(post, Post$$Titled)`, a `T: Titled` passes its witness, and an `any Titled` is opened (`item.self`, `item.w`).
  - The conformer's own member of the name wins. An extension member that is a requirement is its default implementation, which a conformer without one gets as its witness.
  - `extension Titled where Self: Pinned` gives its members only to a type that is both.
- **IR:** `ExtensionDecl.constraints`, `Witnessed::Default`, `WitnessArg::Opened`, `CheckResult::opened`.
