// What Bloom's Markdown parsers read a document into: its blocks, each with the source lines it was read from, and a block's inline
// runs (`markdown.ts` draws them).

/** A run of text inside a block. Links are already vetted: an unsafe URL never becomes one. */
export type MarkdownInline =
  | { type: 'text'; value: string }
  | { type: 'code'; value: string }
  | { type: 'emphasis' | 'strong' | 'delete'; children: MarkdownInline[] }
  | { type: 'link'; url: string; label?: string; children: MarkdownInline[] }
  | { type: 'break' };

export type MarkdownColumnAlign = 'left' | 'center' | 'right';

export interface MarkdownListItem {
  /** `true` / `false` for a task item (`[x]` / `[ ]`), `undefined` for a plain one. */
  checked?: boolean;
  children: MarkdownBlock[];
}

/**
 * A block. Blocks that hold running text keep it as SOURCE (`text`): the inline
 * pass runs where the block renders, so the tail can be read as streaming
 * without the finished blocks above it knowing.
 */
export type MarkdownBlock =
  | { type: 'heading'; level: 1 | 2 | 3 | 4 | 5 | 6; text: string }
  | { type: 'paragraph'; text: string }
  | { type: 'code'; language?: string; code: string }
  | { type: 'quote'; children: MarkdownBlock[] }
  | { type: 'list'; ordered: boolean; start: number; items: MarkdownListItem[] }
  | { type: 'rule' }
  | {
      type: 'table';
      align: Array<MarkdownColumnAlign | undefined>;
      header: string[];
      rows: string[][];
    };

/** A top-level block with the source lines it was read from, the key that keeps it stable. */
export interface MarkdownSegment {
  source: string;
  block: MarkdownBlock;
}
