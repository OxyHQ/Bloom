---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- An enum with payloads can be `Codable` (Swift 5.5's synthesis). A case is coded as an object named after it, holding its payloads by their labels: `{"circle": {"radius": 1}}`, with `_0`, `_1` for unlabelled payloads and `{"empty": {}}` for a case without one. An unknown case is a decoding error that names the cases.
- A generic `Codable` enum is not supported yet.
- The standard library gains `jsonCaseKey`.
