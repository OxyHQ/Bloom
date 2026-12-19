---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Breaking
existing: changed
opt-in: 'import AgentLog (its AgentLogRow, AgentLogWorkingRow and AgentLogShimmerText replace the removed nodes)'
---

- The language's `AgentLogRow`, `AgentLogShimmerText` and `AgentLogWorkingRow` nodes, which no platform drew (B0960), are gone from
  the spec: the names are BloomUI's `AgentLog` module's views (`import AgentLog`).
