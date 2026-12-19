---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
existing: unchanged
opt-in: 'import AgentLog: AgentLogRow, AgentLogGuide, AgentLogWorkingRow, AgentLogShimmerText'
---

- BloomUI's `AgentLog` exports the parts its logs are built from, for an app's own log (a thought panel): `AgentLogRow(last:, inset:,
  content:)` (a row that opens as it arrives, beside its guide), `AgentLogGuide(last:, width:)`, `AgentLogWorkingRow(label:)` (the
  running tail, off the guide) and `AgentLogShimmerText(text:)` (a line still being worked on, the highlight crossing it every 3.4 s);
  `AgentTurn`'s `ShimmerLabel` is public, the one shimmer both draw. Each part reads reduced motion itself, as the kit's
  `useAgentLogMotion` did for a log. `TaskList` and `WebSearch` draw from the same parts, unchanged.
