---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- `bloom run web`'s server answers every address with no file behind it with the app's page, including one that ends like a file name (`/@john.doe`, a handle with a dot): it was a 404. Only a request that is not a page load for a missing asset of a kind the build writes is still one.
