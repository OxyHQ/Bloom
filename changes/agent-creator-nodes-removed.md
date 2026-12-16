---
package: '@oxy.so/bloom-language'
bump: minor
section: Compatibility
existing: unchanged
---

- The spec's `AgentCreator`, `AgentCreatorField`, `AgentCreatorSection` and `SelectedAgentPreview` nodes are gone: no renderer drew
  them (the DOM stopped at B0960, Compose and SwiftUI had none). They are BloomUI's now, `import AgentCreator` and
  `import AgentTeam`, drawn on every platform.
