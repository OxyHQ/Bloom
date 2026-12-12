---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- iOS: an optional view prop, unwrapped and handed to another view's builder slot (`if let actions { Reveal(actions: actions) }`), compiles: the Swift backend erases it for the slot (`{ AnyView(actions()) }`), as `() -> any View` fits no slot's type parameter ("type 'any View' cannot conform to 'View'", BloomUI's ThreadBubble, which stopped Gemies' iOS build). A view's own builder props are still handed on as they are.
