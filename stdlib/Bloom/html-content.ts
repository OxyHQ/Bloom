// `HTMLContent` (HTML.bloom) on the web (the DOM renderer): a sanitised document drawn in a shadow root. The tree comes as data
// (`[name, {attributes}, [children]]`, a text a string) and is built node by node with `createElement`, `setAttribute` and text nodes: no
// markup is ever parsed here, so what is drawn is exactly the tree `sanitizeHTML` kept. The shadow root keeps the document's stylesheets to
// itself; the host's `contain: content` keeps its layout and painting inside the view (a `position: fixed` element is fixed to the view, not
// the window). Images load under the page's Content Security Policy. A link is opened outside, never in the app's page: http(s) in a new
// tab, `mailto:` and `tel:` by the system; a `#` link scrolls the document's own element into view. Off a browser there is nothing to draw.

type Tree = string | [string, Record<string, string>, Tree[]];

/** The schemes a press may open, checked again here whatever the tree says. */
const OPENABLE = new Set(['http:', 'https:', 'mailto:', 'tel:']);

/** The document's frame: the theme's ink and accent, pictures and tables kept in the column, quotes drawn as a mail client draws them. */
const BASE_CSS = `
:host { display: block; contain: content; min-width: 0; max-width: 100%; color: var(--foreground); overflow-wrap: break-word; }
.bl-html-body { overflow-x: auto; overflow-y: hidden; font: inherit; line-height: 1.5; }
.bl-html-body img { max-width: 100%; height: auto; }
.bl-html-body a { color: var(--primary-text, var(--primary)); }
.bl-html-body pre, .bl-html-body code { white-space: pre-wrap; overflow-wrap: break-word; }
.bl-html-body table { max-width: 100%; }
.bl-html-body blockquote { margin: 0 0 0 8px; padding-left: 12px; border-left: 3px solid var(--border); color: var(--muted-foreground); }
`;

let baseSheet: CSSStyleSheet | undefined;

/** The base stylesheet, made once and adopted by every document (constructable, so no inline `<style>` is written for it). */
function base(doc: Document): CSSStyleSheet | undefined {
  const Sheet = (doc.defaultView as unknown as { CSSStyleSheet?: typeof CSSStyleSheet } | null)
    ?.CSSStyleSheet;
  if (!Sheet) return undefined;
  if (!baseSheet) {
    try {
      baseSheet = new Sheet();
      baseSheet.replaceSync(BASE_CSS);
    } catch {
      baseSheet = undefined;
    }
  }
  return baseSheet;
}

/** A link's address when a press may open it: one of `OPENABLE`'s schemes, parsed cleanly. */
export function openableURL(href: string | null): string | null {
  if (!href) return null;
  try {
    const url = new URL(href);
    return OPENABLE.has(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}

/** The tree's nodes, built under `parent`. */
export function buildTree(doc: Document, parent: Node, nodes: readonly Tree[]): void {
  for (const node of nodes) {
    if (typeof node === 'string') {
      parent.appendChild(doc.createTextNode(node));
      continue;
    }
    const [name, attributes, children] = node;
    let element: Element;
    try {
      element = doc.createElement(name);
    } catch {
      // A name the DOM refuses: its content, without it.
      buildTree(doc, parent, children);
      continue;
    }
    for (const [key, value] of Object.entries(attributes)) {
      try {
        element.setAttribute(key, value);
      } catch {
        // An attribute name the DOM refuses is not drawn.
      }
    }
    if (name === 'style') {
      element.textContent = children.filter((c): c is string => typeof c === 'string').join('');
    } else {
      buildTree(doc, element, children);
    }
    parent.appendChild(element);
  }
}

export function htmlContentSurface(
  tree: string,
  _html: string,
  // Android's request allowlist; the web's is the page's Content Security Policy.
  _hosts: readonly string[],
  label: string,
): Node {
  const doc = (globalThis as { document?: Document }).document;
  const host = doc?.createElement('div');
  if (!doc || !host) return doc?.createTextNode('') ?? ({} as Node);
  host.className = 'bl-html-content';
  if (label) {
    host.setAttribute('role', 'document');
    host.setAttribute('aria-label', label);
  }
  let nodes: Tree[] = [];
  try {
    nodes = JSON.parse(tree) as Tree[];
  } catch {
    nodes = [];
  }
  const root = host.attachShadow({ mode: 'open' });
  const sheet = base(doc);
  if (sheet) root.adoptedStyleSheets = [sheet];
  const body = doc.createElement('div');
  body.className = 'bl-html-body';
  buildTree(doc, body, nodes);
  root.appendChild(body);
  root.addEventListener('click', (event) => {
    const target = event.target as Element | null;
    const link = target?.closest?.('a, area');
    if (!link) return;
    event.preventDefault();
    const href = link.getAttribute('href')?.trim() ?? '';
    if (href.startsWith('#')) {
      let id = href.slice(1);
      try {
        id = decodeURIComponent(id);
      } catch {
        // Not percent-encoded: as written.
      }
      const destination = id
        ? (root.getElementById(id) ?? root.querySelector(`[name="${CSS.escape(id)}"]`))
        : null;
      destination?.scrollIntoView({ block: 'start' });
      return;
    }
    const url = openableURL(href);
    if (!url) return;
    const win = doc.defaultView;
    if (url.startsWith('http')) win?.open(url, '_blank', 'noopener,noreferrer');
    else if (win) win.location.href = url;
  });
  return host;
}
