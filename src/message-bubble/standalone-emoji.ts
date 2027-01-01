import emojiRegex from 'emoji-regex';

// Match whole Unicode emoji sequences at the current position. The generated
// matcher also works on native engines without Intl.Segmenter or RegExp v mode.
const emojiAt = new RegExp(emojiRegex().source, 'y');
const spaceAt = /\s*/y;

/** The display text of a message containing only one to three emoji, otherwise undefined. */
export function standaloneEmojiText(text: string | undefined): string | undefined {
  if (!text) return undefined;
  let end = 0;
  let count = 0;
  while (end < text.length) {
    spaceAt.lastIndex = end;
    spaceAt.exec(text);
    end = spaceAt.lastIndex;
    if (end === text.length) break;
    if (count === 3) return undefined;
    emojiAt.lastIndex = end;
    if (!emojiAt.test(text)) return undefined;
    end = emojiAt.lastIndex;
    // Keyboards can append a presentation selector even to a default-emoji glyph.
    if (text[end] === '\uFE0F' && text[end - 1] !== '\uFE0F') end++;
    count++;
  }
  return count > 0 ? text.trim().replace(/\s+/g, ' ') : undefined;
}
