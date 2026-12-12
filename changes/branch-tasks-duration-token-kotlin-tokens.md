---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Fixed
---

- Web: a `.task` or an `.onChange` on the view of a branch of the body (`if`, `else if`, `else`, `if let`, a `switch` case) runs while that branch is drawn and stops with it; the web's code dropped it without a word (Compose and SwiftUI ran it). The checker takes them at every branch of a root `if` or `switch` (an `else if` or an `if` whose test called something was B0431 before). A test walks each hook through each branch position on the web, Compose and SwiftUI, and holds a `.task` in a `for` row or inside a container to B0431.
- The duration scale's token type is `DurationToken` (`.fast`, `"250"`): `Duration` is the standard library's time span, which the name always meant, so a value of the scale could not be named and `.delay(d)`, `.crossFade(d)`, `.openDelay(d)` and the others took no variable. `DurationToken` is `Tokens.Duration` on SwiftUI.
- Android: a token of a parameter Kotlin had no class for (`.ring(.primary, .hairline)`, a table's or a column's `.minWidth`) is read from its token set's class; it named a `Tokens` nothing declares and kotlinc refused the app. A colour `.background(.card, .center)` is the colour (its alignment places nothing in a fill; it was written as the fill's corner). A generic node's signature (`fun <T> Option(`) is read too, so a parameter it does not take (`Option(…).foreground(…)`) is reported instead of written. The token-argument golden has no list of cases kotlinc may refuse any more: every case it walks compiles.
- SwiftUI: `.presentationDetents` is reported (`bloom check --platform ios` fails) until a sheet's resting heights are drawn on iOS; it was ignored.
