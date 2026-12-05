// What the standalone DOM runtime takes of Bloom's Markdown (`markdown.ts`): the parsers the React `Markdown`
// reads (`src/markdown`, no React in them), which `generate.ts` bundles into `markdown-parser.generated.js`, so
// the page and the React component read a document with one parser.
export { parseMarkdown } from '../../../../src/markdown/parse-blocks';
export { parseInline } from '../../../../src/markdown/parse-inline';
