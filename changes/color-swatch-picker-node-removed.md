---
package: '@oxy.so/bloom-language'
bump: minor
section: Compatibility
existing: unchanged
---

- The spec's `ColorSwatchPicker` node is gone: no renderer drew it and no app wrote it. It is BloomUI's now, `import ColorSwatchPicker`,
  drawn on every platform.
