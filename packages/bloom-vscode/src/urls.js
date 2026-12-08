// A route's address with its values filled in, apart from VS Code so Node can test it.

/** A segment's value: `:id`, `*rest`, `:query?`, after a literal prefix (`@:handle`). */
const PARAM = /^([^:*]*)([:*])([A-Za-z_]\w*)(\?)?$/;

/** The values an address takes: `/p/:id/*rest` → `[{ name: 'id' }, { name: 'rest', rest: true }]`. */
function patternParams(pattern) {
  return pattern
    .split('/')
    .map((segment) => PARAM.exec(segment))
    .filter(Boolean)
    .map(([, , kind, name, optional]) => ({
      name,
      optional: optional === '?',
      rest: kind === '*',
    }));
}

/**
 * `pattern` with `values` (by name) put in, each encoded as a path segment (a catch-all's
 * slashes kept); an Optional value left empty drops its segment.
 */
function fillPattern(pattern, values = {}) {
  const segments = pattern.split('/').flatMap((segment) => {
    const param = PARAM.exec(segment);
    if (!param) return [segment];
    const [, prefix, kind, name, optional] = param;
    const value = values[name] ?? '';
    if (value === '') return optional || kind === '*' ? [] : [prefix];
    if (kind === '*') return value.split('/').map(encodeURIComponent);
    return [prefix + encodeURIComponent(value)];
  });
  const path = segments.join('/');
  return path === '' ? '/' : path;
}

module.exports = { fillPattern, patternParams };
