---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
existing: unchanged
opt-in: 'import Eviction'
---

- `EvictionReportCard` and `EvictionTimeline` (BloomUI's `Eviction` module, `import Eviction`), ported from the kit's code. The report
  card is a published report of an upcoming eviction: its status, day, time and how far off it is, the COARSE area (it has no field for
  a door number), the household's chips, the description, the support counters and the attend, share and contact actions, with the
  community-verified mark. The timeline is a case's history: Tenancy's `TenancyTimeline` with a glyph and a tone per kind and the
  source beside each date. One `.bloom` source draws them on the web and Android; their words are catalog keys (`eviction.*`) with
  English defaults, and the mappings are plain functions with their tests.
