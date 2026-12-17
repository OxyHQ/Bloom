// `RichTextField` (RichText.bloom) on the web (the DOM renderer): a `contenteditable` element whose markup is the binding's value. It
// reports what the person writes (an input method's composition once it ends), the formats active at the caret, and takes a paste as
// plain text. A value the app writes is drawn from its sanitised tree (`buildTree`, no markup parsed); the value the field reported
// itself is already on screen and never written back, which would move the caret or drop what was typed since. The selection is kept
// while a toolbar press takes the focus, so a command acts on what was selected.

import { $effect, untrack } from '@oxy.so/bloom-language/dom';
import { buildTree } from './html-content';

type Tree = string | [string, Record<string, string>, Tree[]];

interface Session {
  editor?: HTMLElement;
  /** The value the field reported last: already in the DOM. */
  emitted: string | null;
  /** The selection inside the field, kept for a command run from outside it. */
  range: Range | null;
  composing: boolean;
  emit?: () => void;
  formats?: () => void;
}

/** The commands whose state the toolbar shows. */
const FORMATS = [
  'bold',
  'italic',
  'underline',
  'strikeThrough',
  'insertUnorderedList',
  'insertOrderedList',
];

/** The field's frame: the theme's ink, the placeholder in the muted ink before the caret, quotes and links as a message draws them. */
const CSS = `
.bl-rich-text { display: block; min-width: 0; min-height: calc(var(--bl-rich-text-lines, 8) * 1lh); outline: none; color: var(--foreground);
  font: inherit; line-height: 1.6; overflow-wrap: break-word; white-space: pre-wrap; cursor: text; }
.bl-rich-text[data-empty]::before { content: attr(data-placeholder); color: var(--muted-foreground); float: left; height: 0;
  pointer-events: none; }
.bl-rich-text a { color: var(--primary-text, var(--primary)); }
.bl-rich-text img { max-width: 100%; height: auto; }
.bl-rich-text blockquote { margin: 0 0 0 8px; padding-left: 12px; border-left: 3px solid var(--border); color: var(--muted-foreground); }
.bl-rich-text ul, .bl-rich-text ol { padding-left: 24px; }
`;

let adopted = false;

/** The field's stylesheet, adopted by the document once (constructable: no inline `<style>`). */
function adopt(doc: Document): void {
  if (adopted) return;
  const Sheet = (doc.defaultView as unknown as { CSSStyleSheet?: typeof CSSStyleSheet } | null)
    ?.CSSStyleSheet;
  if (!Sheet || !('adoptedStyleSheets' in doc)) return;
  try {
    const sheet = new Sheet();
    sheet.replaceSync(CSS);
    doc.adoptedStyleSheets = [...doc.adoptedStyleSheets, sheet];
    adopted = true;
  } catch {
    // A document that takes no constructed sheet draws the field unstyled.
  }
}

/**
 * What the field reports for its DOM: its markup, or `''` when it holds nothing at all (an empty element, or the lone `<br>` a browser
 * leaves once everything is deleted). Blank lines and leading spaces are content: reporting `''` for them rewrote the field to nothing
 * under the caret.
 */
export function editorValue(html: string, text: string): string {
  return text === '' && (html === '' || /^<br\s*\/?>$/i.test(html)) ? '' : html;
}

export function richTextSession(): Session {
  return { emitted: null, range: null, composing: false };
}

export function richTextFormats(): boolean {
  return true;
}

export function richTextSurface(
  session: Session,
  read: () => string,
  write: (html: string) => void,
  tree: (html: string) => string,
  _toText: (html: string) => string,
  _fromText: (text: string) => string,
  placeholder: string,
  label: string,
  lines: number,
  autoFocus: boolean,
  onFormats: (names: string[]) => void,
  onComposing: (on: boolean) => void,
): Node {
  const doc = (globalThis as { document?: Document }).document;
  const editor = doc?.createElement('div');
  if (!doc || !editor) return doc?.createTextNode('') ?? ({} as Node);
  adopt(doc);
  editor.className = 'bl-rich-text';
  editor.setAttribute('contenteditable', 'true');
  editor.setAttribute('role', 'textbox');
  editor.setAttribute('aria-multiline', 'true');
  if (label) editor.setAttribute('aria-label', label);
  if (placeholder) editor.setAttribute('data-placeholder', placeholder);
  editor.style.setProperty('--bl-rich-text-lines', String(lines));
  session.editor = editor;

  const markEmpty = () => {
    editor.toggleAttribute(
      'data-empty',
      (editor.textContent ?? '') === '' && !editor.querySelector('img, li, blockquote'),
    );
  };
  const formats = () => {
    const active = FORMATS.filter((command) => {
      try {
        return doc.queryCommandState(command);
      } catch {
        return false;
      }
    });
    onFormats(active);
  };
  const emit = () => {
    const next = editorValue(editor.innerHTML, editor.textContent ?? '');
    session.emitted = next;
    markEmpty();
    write(next);
  };
  session.emit = emit;
  session.formats = formats;

  editor.addEventListener('input', () => {
    if (session.composing) return;
    emit();
    formats();
  });
  editor.addEventListener('compositionstart', () => {
    session.composing = true;
    onComposing(true);
  });
  editor.addEventListener('compositionend', () => {
    session.composing = false;
    onComposing(false);
    emit();
  });
  // A paste is plain text: markup from the clipboard would become live DOM on this page.
  editor.addEventListener('paste', (event) => {
    event.preventDefault();
    doc.execCommand('insertText', false, event.clipboardData?.getData('text/plain') ?? '');
  });
  editor.addEventListener('keydown', (event) => {
    if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
    const command = { b: 'bold', i: 'italic', u: 'underline' }[event.key.toLowerCase()];
    if (!command) return;
    event.preventDefault();
    doc.execCommand(command);
    emit();
    formats();
  });

  // The selection is the document's: kept while it is inside the field, with the formats at it.
  $effect(() => {
    const changed = () => {
      const selection = doc.getSelection();
      if (!selection?.rangeCount || !editor.contains(selection.anchorNode)) return;
      session.range = selection.getRangeAt(0).cloneRange();
      formats();
    };
    doc.addEventListener('selectionchange', changed);
    return () => {
      doc.removeEventListener('selectionchange', changed);
      if (session.composing) {
        session.composing = false;
        onComposing(false);
      }
      if (session.editor === editor) session.editor = undefined;
    };
  });

  // The app's value, drawn when it is not the field's own: now (the first frame holds it), then whenever the binding changes.
  const show = (value: string) => {
    if (value === session.emitted) return;
    if (editorValue(editor.innerHTML, editor.textContent ?? '') === value) return;
    let nodes: Tree[] = [];
    try {
      nodes = value ? (JSON.parse(tree(value)) as Tree[]) : [];
    } catch {
      nodes = [];
    }
    editor.replaceChildren();
    buildTree(doc, editor, nodes);
    session.emitted = value;
    session.range = null;
    markEmpty();
  };
  show(untrack(read) ?? '');
  markEmpty();
  $effect(() => {
    show(read() ?? '');
    return undefined;
  });

  if (autoFocus) {
    const frame = (globalThis as { requestAnimationFrame?: (run: () => void) => number })
      .requestAnimationFrame;
    if (frame) frame(() => editor.focus());
  }
  return editor;
}

/** A command on the field's selection: the one kept while the focus was away, put back first. */
export function richTextRun(session: Session, command: string, argument: string): void {
  const editor = session.editor;
  const doc = (globalThis as { document?: Document }).document;
  if (!editor || !doc) return;
  editor.focus();
  const selection = doc.getSelection();
  if (session.range && selection && editor.contains(session.range.commonAncestorContainer)) {
    selection.removeAllRanges();
    selection.addRange(session.range);
  }
  doc.execCommand(command, false, argument || undefined);
  session.emit?.();
  session.formats?.();
}

export function richTextFocus(session: Session): void {
  session.editor?.focus();
}
