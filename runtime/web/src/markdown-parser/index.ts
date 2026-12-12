// Bloom's Markdown parsers (recovered from the React kit's `src/markdown`, which the DOM read as a bundle): a document's blocks, read
// once per change and kept stable by their source (`parseMarkdown`), and a block's inline runs, read where it is drawn so a streaming
// tail can be read as streaming (`parseInline`).
export { parseMarkdown } from './parse-blocks';
export { parseInline } from './parse-inline';
export type {
  MarkdownBlock,
  MarkdownColumnAlign,
  MarkdownInline,
  MarkdownListItem,
  MarkdownSegment,
} from './types';
