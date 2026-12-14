---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
existing: unchanged
opt-in: '.popOnActivate()'
---

- The DOM's `Button` takes `.popOnActivate()`: its label's glyph pops (`.bl-button-pop`, the shared `bl-pop` keyframes on
  `--motion-pop`) when a press turns `.selected` on; never for a state that arrives with no press, nor under
  `prefers-reduced-motion`; turned off, it is at rest.
