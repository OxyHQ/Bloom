// error: error[B0503]: `.paused` takes 1 argument(s), not 0
  --> <package>/Sources/AgentAvatar/agent_avatar.bloom:14:53
   |
14 |       AgentAvatar({ preset: "gus", color: accent }).paused()
   |                                                     ^^^^^^ wrong number of arguments
   |
help: write `.paused(value)`: a parameter marked ? is optional
   = docs: https://github.com/OxyHQ/Bloom/blob/main/docs/bloom-language-modifiers.mdx#paused
