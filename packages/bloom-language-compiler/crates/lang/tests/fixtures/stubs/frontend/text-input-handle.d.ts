// Mention's MentionTextInput handle: what a composer's ref holds.
export interface MentionTextInputHandle {
  focus(): void;
  insertText(text: string): void;
}
export type Keyed<K, V> = { key: K; value: V };
