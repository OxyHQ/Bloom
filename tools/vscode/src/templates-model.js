// The new-file templates (a route of `app/`, a screen, a component) as `bloom new` lays an app
// out, apart from VS Code so Node can test them: where each file goes and what it holds.
const path = require('node:path');

/** `post-card`, `post_card`, `postCard` → `PostCard`. */
const pascal = (text) =>
  text
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join('');

/** `PostCard` → `post-card`: a folder's or a file of `app/`'s name. */
const kebab = (text) =>
  text
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase();

/**
 * A route's file and screen from its address as `app/` writes it (`settings`, `p/[id]`,
 * `@[handle]`, `docs/[...rest]`, `search/[[query]]`, `(shop)/cart`, `/` is `index`): the screen is
 * named after the last segment that is no value (`PScreen`, `DocsScreen`; `index` names its folder,
 * `Home` at the top), and each value is a stored property of the type its brackets say.
 */
function routeTemplate(address) {
  const clean = address
    .trim()
    .replace(/^\/+|\/+$/g, '')
    .replace(/\.bloom$/, '');
  const segments = clean === '' ? ['index'] : clean.split('/');
  const values = [];
  for (const segment of segments) {
    for (const [, inner] of segment.matchAll(/\[([^\]]*\]?)\]/g)) {
      if (inner.startsWith('[') || inner.endsWith(']')) {
        values.push({ name: inner.replace(/^\[|\]$/g, ''), type: 'String?' });
      } else if (inner.startsWith('...')) values.push({ name: inner.slice(3), type: '[String]' });
      else values.push({ name: inner, type: 'String' });
    }
  }
  const named = segments
    .filter((s) => !/^\(.*\)$/.test(s))
    .map((s) => s.replace(/@?\[[^\]]*\]?\]/g, '').replace(/^\+/, ''))
    .filter((s) => s !== '' && s !== 'index');
  // A file that is all values (`@[handle]`) is named after its last value.
  const last = named.at(-1) ?? values.at(-1)?.name;
  const screen = `${last ? pascal(last) : 'Home'}Screen`;
  const pathShown = `/${segments
    .filter((s) => !/^\(.*\)$/.test(s) && s !== 'index')
    .map((s) =>
      s
        .replace(/\[\[([^\]]+)\]\]/g, ':$1?')
        .replace(/\[\.\.\.([^\]]+)\]/g, '*$1')
        .replace(/\[([^\]]+)\]/g, ':$1'),
    )
    .join('/')}`;
  const props = values.map((v) => `  let ${v.name}: ${v.type}\n`).join('');
  // The first value, as text: a catch-all's segments joined, an Optional's text or none.
  const first = values[0];
  const asText = !first
    ? ''
    : first.type === '[String]'
      ? ` \\(${first.name}.joined(separator: "/"))`
      : first.type === 'String?'
        ? ` \\(${first.name} ?? "")`
        : ` \\(${first.name})`;
  const shown = `Text("${screen.replace(/Screen$/, '')}${asText}")`;
  const text = `/// The screen at \`${pathShown}\`.
struct ${screen}: View {
${props}${props ? '\n' : ''}  var body: some View {
    VStack(alignment: .leading, spacing: .md) {
      ${shown}.font(.title1).weight(.semibold)
    }
    .padding(.lg)
    .frame(width: .full)
  }
}
`;
  return {
    file: path.join('app', `${segments.join('/')}.bloom`),
    screen,
    address: pathShown,
    text,
  };
}

/**
 * A component: `components/<module folder>/<Name>.bloom`, a public view of its own module (the
 * folder's name in PascalCase is the module, `import PostCard`), with a preview view beside it
 * that draws it with sample values (what the live preview shows of the file).
 */
function componentTemplate(name, module = name) {
  const view = pascal(name);
  const text = `/// ${view}: a title over a line of text.
public struct ${view}: View {
  let title: String
  var detail: String = ""

  public var body: some View {
    VStack(alignment: .leading, spacing: .xs) {
      Text(title).font(.headline)
      if !detail.isEmpty {
        Text(detail).foregroundStyle(.muted)
      }
    }
    .padding(.md)
  }
}

/// ${view} with sample values: the live preview draws it.
struct ${view}Preview: View {
  var body: some View {
    ${view}(title: "Title", detail: "A line of detail")
  }
}
`;
  return {
    file: path.join('components', kebab(module), `${view}.bloom`),
    view,
    module: pascal(module),
    text,
  };
}

/**
 * A screen of a module (for an app whose routes are a hand-written `Routable` enum, or a screen
 * pushed inside another): `components/<module folder>/<Name>Screen.bloom`, its title and its content
 * in a scroll.
 */
function screenTemplate(name, module = name) {
  const base = pascal(name).replace(/Screen$/, '');
  const screen = `${base}Screen`;
  const text = `/// The ${base} screen.
public struct ${screen}: View {
  public var body: some View {
    ScrollView {
      VStack(alignment: .leading, spacing: .md) {
        Text("${base}")
      }
      .padding(.lg)
      .frame(width: .full)
    }
    .title("${base}")
  }
}
`;
  return {
    file: path.join('components', kebab(module), `${screen}.bloom`),
    screen,
    module: pascal(module),
    text,
  };
}

module.exports = { componentTemplate, kebab, pascal, routeTemplate, screenTemplate };
