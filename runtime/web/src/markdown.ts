// `Markdown(source)` on the DOM (ADR 0004): Bloom's `Markdown` (`src/markdown`) without React. The parsers are the
// React component's own (`markdown-parser/`, recovered from its `src/markdown/parse-blocks.ts` and `parse-inline.ts`),
// so a document reads the same on the page and on Android; the blocks are
// drawn as `MarkdownBlocks.tsx` draws them (the ramp of `.size`, a block gap, a list's hanging marker, a quote's
// edge, a rule, a table, a task list's box), the text in the page's colours.
//
// Streaming: a reply that grows is parsed again, but a block whose source did not change keeps its element, and
// the last one is read as unfinished (`.streaming()`), so a trailing `**bold` or an open fence is closed
// instead of showing its markers.

import { bind, doc, el } from './core';
import { GlyphMetaCheckpano, GlyphContentCopy } from './glyphs';
import {
  type MarkdownBlock as Block,
  type MarkdownInline as Inline,
  type MarkdownSegment as Segment,
  parseInline,
  parseMarkdown,
} from './markdown-parser';
import type { BloomElement } from './nodes';
import { m$iconOnly, m$size, m$style } from './modifiers';
import { Button, Icon } from './nodes';
import { $v, type Value, callback, effect } from './reactive';
import { bloomWord, nameWithWord } from './bloom-words';
import { refusedLink } from './open-url';

const BULLETS = ['•', '◦', '▪'];

/** How long a copy button says "Copied" before it offers the copy again, in ms. */
const COPIED_MS = 1500;

/** A code block's copy button: the block's code to the clipboard, then the check for a moment. */
function copyButton(code: string): HTMLElement {
  // Bloom's Button (ADR 0015): icon-only, plain, compact.
  const button = m$iconOnly(m$size(m$style(Button(Icon(GlyphContentCopy)), 'plain'), 'compact'));
  button.classList.add('bl-md-copy');
  // "Copy", then "Copied" for a moment, in the reader's language (a language change draws the word again).
  let copied = false;
  effect(() => button.setAttribute('aria-label', bloomWord(copied ? 'copied' : 'copy')));
  let timer: ReturnType<typeof setTimeout> | undefined;
  button.addEventListener('click', () => {
    void navigator.clipboard?.writeText(code).then(() => {
      copied = true;
      button.setAttribute('aria-label', bloomWord('copied'));
      button.dataset.copied = '';
      clearTimeout(timer);
      timer = setTimeout(() => {
        copied = false;
        button.setAttribute('aria-label', bloomWord('copy'));
        delete button.dataset.copied;
      }, COPIED_MS);
    });
  });
  return button;
}

/** The text of a run of inline nodes, appended to `parent`. */
function inlines(
  parent: Node,
  nodes: readonly Inline[],
  open: ((url: string) => void) | null,
): void {
  for (const node of nodes) {
    switch (node.type) {
      case 'text':
        parent.appendChild(doc().createTextNode(node.value ?? ''));
        break;
      case 'code': {
        const code = el('code', 'bl-md-code');
        code.textContent = node.value ?? '';
        parent.appendChild(code);
        break;
      }
      case 'break':
        parent.appendChild(doc().createElement('br'));
        break;
      case 'link': {
        const a = el('a', 'bl-md-link');
        // A refused scheme (`javascript:`, `data:`, …: `refusedLink`) leaves the words with no address.
        if (!refusedLink(node.url)) a.href = node.url ?? '';
        if (open) {
          a.addEventListener('click', (event) => {
            event.preventDefault();
            open(node.url ?? '');
          });
        } else {
          a.target = '_blank';
          a.rel = 'noopener noreferrer';
        }
        inlines(a, node.children ?? [], open);
        parent.appendChild(a);
        break;
      }
      default: {
        const tag = node.type === 'strong' ? 'strong' : node.type === 'emphasis' ? 'em' : 'del';
        const span = doc().createElement(tag);
        inlines(span, node.children ?? [], open);
        parent.appendChild(span);
      }
    }
  }
}

/** A line of text (a paragraph, a heading, a cell) with its inline runs. */
function line(
  tag: 'p' | 'div' | 'span',
  cls: string,
  source: string,
  streaming: boolean,
  open: ((url: string) => void) | null,
): HTMLElement {
  const e = el(tag, cls);
  inlines(e, parseInline(source, streaming), open);
  return e;
}

/** A column of blocks. */
function blocks(
  list: readonly Block[],
  streaming: boolean,
  depth: number,
  open: ((url: string) => void) | null,
  tight = false,
): HTMLElement {
  const column = el('div', tight ? 'bl-md-blocks bl-md-tight' : 'bl-md-blocks');
  list.forEach((block, index) => {
    column.appendChild(draw(block, streaming && index === list.length - 1, depth, open));
  });
  return column;
}

function draw(
  block: Block,
  streaming: boolean,
  depth: number,
  open: ((url: string) => void) | null,
): HTMLElement {
  switch (block.type) {
    case 'paragraph':
      return line('p', 'bl-md-p', block.text ?? '', streaming, open);
    case 'heading': {
      const level = Math.min(6, Math.max(1, block.level ?? 1));
      const h = line('div', `bl-md-h bl-md-h${level}`, block.text ?? '', streaming, open);
      h.setAttribute('role', 'heading');
      h.setAttribute('aria-level', String(level));
      return h;
    }
    case 'code': {
      const box = el('div', 'bl-md-codeblock');
      // The language on the start side and the copy button on the end: one line, kept for a block that names no language too.
      const head = el('div', 'bl-md-codehead');
      const label = el('div', 'bl-md-codelang');
      label.textContent = block.language ?? '';
      head.append(label, copyButton(block.code ?? ''));
      box.appendChild(head);
      const scroll = el('div', 'bl-md-codescroll');
      const pre = el('pre', 'bl-md-pre');
      pre.textContent = block.code ?? '';
      scroll.appendChild(pre);
      box.appendChild(scroll);
      return box;
    }
    case 'quote': {
      const quote = el('blockquote', 'bl-md-quote');
      quote.appendChild(blocks(block.children ?? [], streaming, depth, open));
      return quote;
    }
    case 'rule': {
      const rule = el('div', 'bl-md-rule');
      rule.setAttribute('role', 'separator');
      return rule;
    }
    case 'list': {
      const list = el('div', 'bl-md-list');
      list.setAttribute('role', 'list');
      const items = block.items ?? [];
      items.forEach((item, index) => {
        const row = el('div', 'bl-md-item');
        row.setAttribute('role', 'listitem');
        const marker = el('div', 'bl-md-marker');
        if (item.checked !== undefined) {
          const box = el('span', item.checked ? 'bl-md-task bl-md-task-on' : 'bl-md-task');
          box.setAttribute('role', 'img');
          nameWithWord(box, item.checked ? 'done' : 'todo');
          if (item.checked) box.appendChild(Icon(GlyphMetaCheckpano));
          marker.appendChild(box);
        } else {
          const ordered = block.ordered === true;
          marker.textContent = ordered
            ? `${(block.start ?? 1) + index}.`
            : (BULLETS[depth % BULLETS.length] ?? '•');
          if (ordered) marker.style.minWidth = `${9 * marker.textContent.length + 6}px`;
          else marker.setAttribute('aria-hidden', 'true');
        }
        const content = blocks(
          item.children,
          streaming && index === items.length - 1,
          depth + 1,
          open,
          true,
        );
        row.append(marker, content);
        list.appendChild(row);
      });
      return list;
    }
    case 'table': {
      const scroll = el('div', 'bl-md-tablescroll');
      const table = el('div', 'bl-md-table');
      table.setAttribute('role', 'table');
      const align = block.align ?? [];
      const row = (values: readonly string[], header: boolean, last: boolean) => {
        const r = el('div', header ? 'bl-md-row bl-md-head' : 'bl-md-row');
        r.setAttribute('role', 'row');
        values.forEach((value, column) => {
          const cell = line('div', 'bl-md-cell', value, streaming && last, open);
          cell.setAttribute('role', header ? 'columnheader' : 'cell');
          const a = align[column];
          if (a) cell.style.textAlign = a;
          r.appendChild(cell);
        });
        return r;
      };
      table.appendChild(row(block.header ?? [], true, false));
      const rows = block.rows ?? [];
      rows.forEach((values, index) =>
        table.appendChild(row(values, false, index === rows.length - 1)),
      );
      scroll.appendChild(table);
      return scroll;
    }
  }
}

/**
 * `Text(InlineMarkdown(source))`: Bloom's `InlineMarkdown` (`src/markdown/InlineMarkdown.tsx`), the source's spans as runs of the text it is
 * in, parsed as a paragraph's runs are: strong, emphasis, strike, code spans and links, each inheriting the text's size, line height and colour
 * (nested, as the React path nests `Text`). `.streaming()` closes what a text still arriving left open; `.onLinkPress(open)` takes a link press
 * (the page follows the address in a new tab without it).
 */
export function InlineMarkdown(source: Value<string>): BloomElement {
  const e: BloomElement = el('span', 'bl-md-inline');
  let streaming = false;
  let open: ((url: string) => void) | null = null;
  const render = () => {
    e.replaceChildren();
    inlines(e, parseInline($v(source) ?? '', streaming), open);
  };
  bind(source, render);
  const own: Record<string, (...args: never[]) => void> = {
    streaming: (v: Value<boolean> = true) =>
      bind(v, (on) => {
        streaming = !!on;
        render();
      }),
    onLinkPress: (action: (url: string) => unknown) => {
      const run = callback(action);
      open = (url) => void run?.(url);
      render();
    },
  };
  e.$own = { ...e.$own, ...own };
  return e;
}

/**
 * `Markdown(source)`: headings, paragraphs, lists (nested, ordered, task), quotes, rules, tables and fenced
 * code, with strong, emphasis, strike, code spans and links (`http(s):`, `mailto:` or relative). `.size` is
 * `sm`, `md` (default) or `lg`; `.streaming()` reads the last block as unfinished; `.onLinkPress(open)`
 * takes a link press (the page follows the address in a new tab without it).
 */
export function Markdown(source: Value<string>): BloomElement {
  const e: BloomElement = el('div', 'bl-md bl-md-md');
  let streaming = false;
  let open: ((url: string) => void) | null = null;
  let segments: Segment[] = [];
  let drawn: { segment: Segment; node: HTMLElement; streaming: boolean }[] = [];
  const render = () => {
    const text = $v(source) ?? '';
    segments = parseMarkdown(text, segments);
    const next: typeof drawn = [];
    segments.forEach((segment, index) => {
      const last = index === segments.length - 1;
      const before = drawn[index];
      const reading = streaming && last;
      if (before && before.segment === segment && before.streaming === reading) {
        next.push(before);
        return;
      }
      next.push({ segment, node: draw(segment.block, reading, 0, open), streaming: reading });
    });
    e.replaceChildren(...next.map((n) => n.node));
    drawn = next;
  };
  bind(source, render);
  const own: Record<string, (...args: never[]) => void> = {
    size: (v: Value<string>) =>
      bind(v, (size) => {
        e.classList.remove('bl-md-sm', 'bl-md-md', 'bl-md-lg');
        e.classList.add(`bl-md-${size ?? 'md'}`);
      }),
    streaming: (v: Value<boolean> = true) =>
      bind(v, (on) => {
        streaming = !!on;
        drawn = [];
        render();
      }),
    onLinkPress: (action: (url: string) => unknown) => {
      const run = callback(action);
      open = (url) => void run?.(url);
      drawn = [];
      render();
    },
    // Drawing a fenced block in place of the default is a host's; the page draws the default one.
    codeBlock: () => {},
  };
  e.$own = { ...e.$own, ...own };
  return e;
}
