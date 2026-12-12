---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- iOS: a type's codec handed to a container's (`Array.encode(languages, String.encode)`) compiles with Xcode 26: the Swift backend writes it with its type (`String.encode as (String) -> JSONValue`), so Swift no longer weighs the curried `encode(to:)` and fails to infer the array's element ("generic parameter 'Element' could not be inferred", OxyCore's sign-up, which stopped Gemies' iOS build).
