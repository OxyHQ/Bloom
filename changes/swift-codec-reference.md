---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- iOS: a type's codec handed to a container's (`Array.encode(languages, String.encode)`) compiles with Xcode 26: the Swift backend writes the array's type out (`[String].encode(…)`) and the codec with its type (`String.encode as (String) -> JSONValue`), so Swift infers nothing there ("generic parameter 'Element' could not be inferred", OxyCore's sign-up, which stopped Gemies' iOS build).
