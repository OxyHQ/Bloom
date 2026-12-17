---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Compatibility
existing: unchanged
---

- `AgentProgress`, `AgentProgressLoadingText` and `AgentThinking` leave the language's nodes, with the `.textVariant()`
  modifier and the `agentThinkingStyle` and `agentThinkingTone` token sets only they took: no renderer drew them (the DOM
  stopped with B0960, Compose drew nothing). BloomUI's `AgentTurn` module draws them, under the same names.
