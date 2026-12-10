// What the live preview shows for a file and what it draws in, apart from VS Code so Node can
// test it: the route a file is (its address, when it takes no value), else a view of it that can
// be drawn by itself (one that needs no value), and the devices it frames the page in.
const path = require('node:path');

const DEVICES = {
  phone: { label: 'Phone', width: 390, height: 844, frame: 'phone' },
  tablet: { label: 'Tablet', width: 820, height: 1180, frame: 'tablet' },
  desktop: { label: 'Desktop', width: 1280, height: 800, frame: 'window' },
};

/**
 * The views of `text` that can be drawn with no value: a `struct X: View` whose stored
 * properties all have a default (or are state, environment or bindings the view owns), in order.
 */
function mountableViews(text) {
  const out = [];
  const declaration =
    /(^|\n)[ \t]*(?:public |internal )?struct (\w+)(?:<[^>]*>)?\s*:\s*[^{]*\bView\b[^{]*\{/g;
  for (let found = declaration.exec(text); found; found = declaration.exec(text)) {
    const name = found[2];
    const body = text.slice(
      found.index + found[0].length,
      closing(text, found.index + found[0].length - 1),
    );
    // The struct's own lines (one level in): its stored properties.
    const needs = body
      .split('\n')
      .filter((line) => /^\s{1,4}\S/.test(line) && !/^\s{5,}/.test(line))
      .map((line) => line.trim())
      .filter((line) =>
        /^(?:@Binding\s+)?(?:public |private |fileprivate |internal )?(?:let|var) \w+\s*:/.test(
          line,
        ),
      )
      // A binding is always the caller's; another property with a default or a body is the view's own.
      .filter(
        (line) => line.startsWith('@Binding') || (!line.includes('=') && !line.includes('{')),
      );
    if (needs.length === 0) out.push(name);
  }
  return out;
}

/** The index of the `}` that closes the `{` at `open`. */
function closing(text, open) {
  let depth = 0;
  let string = false;
  for (let i = open; i < text.length; i++) {
    const c = text[i];
    if (c === '\\' && string) i++;
    else if (c === '"') string = !string;
    else if (!string && c === '{') depth++;
    else if (!string && c === '}') {
      depth--;
      if (depth === 0) return i;
    }
  }
  return text.length;
}

/**
 * What the preview shows for the file `file` (absolute, its text `text`) of the dev page whose
 * root is `base`, with the app's `routes` (`bloom/routes`' answer): its route's address when it is
 * a route that takes no value (`{ route: '/settings' }`), else one of its views drawn by itself
 * (`{ module: 'components/cards/Card.bloom', view: 'Card' }`), else nothing.
 */
function previewTarget(file, text, base, routes) {
  const route = (routes ?? []).find((r) => r.file === file);
  if (route && !route.params?.some((p) => !p.type.endsWith('?')))
    return { route: route.pattern.replace(/\/:[^/]+\?$/, '') || '/' };
  const module = path.relative(base, file).split(path.sep).join('/');
  if (module.startsWith('..')) return undefined;
  const [view] = mountableViews(text);
  return view ? { module, view } : undefined;
}

module.exports = { DEVICES, mountableViews, previewTarget };
