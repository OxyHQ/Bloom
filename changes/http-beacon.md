---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `HTTPClient.beacon` sends a request that outlives the page, for a report flushed as the page hides or closes (an analytics batch): `fetch`'s `keepalive` on the DOM, with the client's headers and its authorizer's `Authorization` (which `navigator.sendBeacon` cannot carry), and a request on the task scope on Android. Its answer is not read and a failure is dropped.
