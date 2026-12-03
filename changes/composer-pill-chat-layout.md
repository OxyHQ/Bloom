---
package: '@oxy.so/bloom'
bump: minor
section: Added
---

- Add a chat layout to ComposerPill that shares the ChatComposer messaging row and preserves agent controls, uploads, dictation and cancellation. The microphone can stand alone until there is a message to send.
- `ChatComposer` and `ComposerPill` with the chat layout accept a `replyPreview` slot for a dismissible quote on the same surface as the text field.
- The chat composer places attachments and dictation beside the growing capsule, with a send control when a message is ready. Use `ComposerEmojiButton` to search and insert emoji at the current selection.
- The microphone and send control crossfade and resize their slots as the draft changes, with an immediate swap for reduced motion.
- Composer emoji pickers can stay open across insertions, retaining their search and the insertion point. The picker uses a rounded search field and fades overflowing categories into its backing.
- `ReactionPicker` can open as a compact capsule at its trigger. Its width follows the available reactions, including the optional button for more.
