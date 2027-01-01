---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
existing: unchanged
---

- iOS builds now keep the fetch when a view uses a keyed `@Query` or an SDK's `QuerySpec`. Readers share work, observe cache updates and stop polling when the view leaves. The same screens can display in-memory pictures with `imageSource` and refresh a paginated scroll view.
- A picker with an optional selection on iOS can start with a placeholder and deliver a non-optional value when someone chooses an option.
- Shared sign-in screens can call `Browser.clearFragment()` on iOS. It leaves native navigation alone, as native screens have no web address.
