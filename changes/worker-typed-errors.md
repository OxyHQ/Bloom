---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
existing: changed
opt-in: 'a `@worker extern module` that throws a value which is not an `Error`'
---

- A `@worker extern module` that throws a Bloom error value (a fieldless enum's case by its name, a struct as a plain object)
  reaches the page as that value, so `catch MyError.case` and `catch let e as MyError` match it across the worker; an `Error`
  still crosses as its name and message. `@oxy.so/bloom-language/dom/isolated-key` is the worker's side of `IsolatedKey`
  (`sealWithIsolatedKey`, `openWithIsolatedKey`, `createIsolatedKey`, `importIsolatedKey`, `hasIsolatedKey`,
  `deleteIsolatedKey`), whose keys a `bloom test` worker keeps on the test's side, so they outlive the worker.
