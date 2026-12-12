---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `ComposerPanel` (BloomUI's `ComposerPanel` module): the two-row composer, a card with the prompt (one line growing to ten, Return
  sends) over the model chip (Bloom's menu of every provider's models, the chosen one checked) and send, or stop while `busy` with
  `onStop`. `ComposerPanel(value: $prompt, providers: providers, model: model, onModelChange: { model = $0 }, busy: running,
  onSubmit: { run($0) })`. One `.bloom` source the web and Android draw.
