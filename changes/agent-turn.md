---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
existing: unchanged
---

- BloomUI's `AgentTurn` (`import AgentTurn`): an agent's turn while it works, on the web, Android and iOS from one source.
  `AgentProgress(steps:completedCount:…)` is the plan's card that ticks its steps off (each step's ring filling over its
  estimate, the plan's ring the whole of it, a minimized bar); `AgentProgressLoadingText(text:)` the working label's shimmer;
  `AgentThinking(label:variant:…)` the line that says what the agent is doing (the dot grid's wave or spin, or the stars, the
  shimmering label, the timer), and once done how long it thought, its reasoning folded under it. Ported from the original
  kit's components with their numbers ([AgentTurn](docs/agent-turn.mdx)).
- `Icon(.sparkle)`: a 4-point sparkle, Oxy's own drawing (`AgentThinking`'s stars).
