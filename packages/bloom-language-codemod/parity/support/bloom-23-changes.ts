/**
 * What Bloom 23 changed on its own in components a Bloom 22 region draws.
 *
 * A region that hands a Bloom component a class is drawn, before, with Bloom 22
 * (`native-frames.tsx`, `web-frames.tsx`), and the after side with this
 * checkout's Bloom. Where the two Blooms draw a component differently for a
 * reason of Bloom's own, the difference is not the codemod's. Each such change
 * is listed here with its commit, as the one value it adds (a prop, an
 * attribute or a CSS declaration with exactly that value), and the Bloom 22 tree
 * takes it only where the after tree has it at the same place and the Bloom 22
 * tree has no value there at all; or, for a value Bloom changed (`was`), only
 * where the Bloom 22 tree has exactly the old value there. Nothing else is
 * folded: any other difference, or the same key at another value, still fails.
 * Native owners that replaced an entire paint layer are compared in
 * `native-owner-changes.ts` by the old and new host shapes.
 *
 * The package's own suites fail when a listed change is no longer met, so the
 * list holds only what still differs (`bloom-22` updated to a release that has
 * the change, the entry goes).
 */
import { nativeOwnerLabels, withNativeOwnerChanges } from './native-owner-changes';

type Platform = 'native' | 'web';

export interface Bloom23Change {
  readonly commit: string;
  readonly what: string;
  readonly platform: Platform;
  /**
   * Where the value sits: a native host's prop, a DOM attribute, a CSS declaration, or an
   * element's children (a gradient's stops), compared by the attributes `key` names.
   */
  readonly in: 'props' | 'attributes' | 'css' | 'children';
  /**
   * The key, or a path into the prop's value (`contentContainerStyle.1.paddingBottom`); for
   * `children`, the space-separated attributes each child is read by (`offset stop-opacity`).
   */
  readonly key: string;
  readonly value: unknown;
  /** The value Bloom 22 drew there, when Bloom 23 changed it rather than added it. */
  readonly was?: unknown;
}

export const BLOOM_23_CHANGES: readonly Bloom23Change[] = [
  {
    commit: '22e4fc8d0',
    what: "The Screen's root view forms a stacking context on Android (collapsable={false}), so a floating header's fade is not clipped",
    platform: 'native',
    in: 'props',
    key: 'collapsable',
    value: false,
  },
  {
    commit: '8ea10f8ac',
    what: 'The surface paint layer is found by its data-bloom-surface-paint attribute, no longer a class',
    platform: 'web',
    in: 'attributes',
    key: 'data-bloom-surface-paint',
    value: '',
  },
  {
    commit: '97a6ec61',
    what: "The Screen's reading column carries data-bloom-reading-content, the hook the app shell's panel layout and the toolbar's foreground mask select it by",
    platform: 'web',
    in: 'attributes',
    key: 'data-bloom-reading-content',
    value: '',
  },
  {
    commit: '97a6ec61',
    what: "A Screen with a floating toolbar is the app shell's reading screen (data-bloom-reading-screen), and its toolbar sits in the reading slot at the top",
    platform: 'web',
    in: 'attributes',
    key: 'data-bloom-reading-screen',
    value: '',
  },
  {
    commit: '97a6ec61',
    what: "A Screen with a floating toolbar is the app shell's reading screen (data-bloom-reading-screen), and its toolbar sits in the reading slot at the top",
    platform: 'web',
    in: 'attributes',
    key: 'data-bloom-reading-slot',
    value: 'top',
  },
  {
    commit: '97a6ec61 (bottom)',
    what: "A Screen with a floating bottom toolbar puts it in the app shell's reading slot at the bottom (data-bloom-reading-slot)",
    platform: 'web',
    in: 'attributes',
    key: 'data-bloom-reading-slot',
    value: 'bottom',
  },
  {
    commit: '669dc15a5',
    what: "PressableScale's press feedback runs on Bloom's motion engine, a CSS transition of its scale on the web",
    platform: 'web',
    in: 'css',
    key: 'transition',
    value: 'scale 100ms cubic-bezier(0.455,0.03,0.515,0.955)',
  },
  // The bottom bar is 62pt (was 58), so a screen's first estimate of a bar's footprint (its height and
  // the 16pt gap) is 78 (was 74), before the bar is measured.
  ...(
    [
      ['bottomOffset', 78, 74],
      ['extraKeyboardSpace', 78, 74],
      ['contentContainerStyle.1.paddingBottom', 94, 90],
    ] as const
  ).map(
    ([key, value, was]): Bloom23Change => ({
      commit: '4de9ab0bc',
      what: "The bottom bar is Apple's 62pt, so the screen's first estimate of its footprint is 78",
      platform: 'native',
      in: 'props',
      key,
      value,
      was,
    }),
  ),
  // One hit-area rule (styles/hit-target): a switch's touch target reaches 48dp on Android above and
  // below its track (was a fixed 8 all round), and a control under a finger carries the web's
  // invisible target box (`data-bloom-hit-target`), which react-native-web's dropped `hitSlop` never was.
  {
    commit: '#1100',
    what: "A sm switch's target reaches Android's 48dp (13 above and below its 22 track, 6 at its sides), was 8 all round",
    platform: 'native',
    in: 'props',
    key: 'hitSlop',
    value: { top: 13, bottom: 13, left: 6, right: 6 },
    was: 8,
  },
  {
    commit: '#1100',
    what: "A control under a finger carries the web's invisible target box, its ::before",
    platform: 'web',
    in: 'attributes',
    key: 'data-bloom-hit-target',
    value: '',
  },
  // The toolbar rename (baa0be3ba): Bloom 22's PageHeader is today's TopToolbar, so the container its
  // children query is named for it.
  {
    commit: 'baa0be3ba',
    what: "The top toolbar's CSS container is named bloom-top-toolbar, it was bloom-page-header",
    platform: 'web',
    in: 'css',
    key: 'container-name',
    value: 'bloom-top-toolbar',
    was: 'bloom-page-header',
  },
];

/**
 * A change that is not one value at one place: a node renamed, or a subtree Bloom 23 draws another way.
 * `fold` returns the node the before tree takes at this place, or undefined where the change does not
 * apply; it applies only where the after node reads exactly as the change says, so any other
 * difference still fails.
 */
export interface Bloom23Rewrite {
  readonly commit: string;
  readonly what: string;
  readonly platform: Platform;
  readonly key: string;
  readonly fold: (before: Tree, after: Tree, inside: readonly Tree[]) => Tree | undefined;
}

const sortedEntries = (record: Tree) =>
  Object.fromEntries(Object.entries(record).sort(([x], [y]) => (x < y ? -1 : x > y ? 1 : 0)));

const attributesOf = (node: Tree): Tree => (node.attributes as Tree | undefined) ?? {};

const TOOLBAR_FROM = 'data-bloom-page-header';
const TOOLBAR_TO = 'data-bloom-top-toolbar';

/** Every tag in a drawn subtree. */
function tagsOf(node: Tree): string[] {
  const children = Array.isArray(node.children) ? (node.children as Tree[]) : [];
  return [String(node.tag), ...children.flatMap(tagsOf)];
}

/** Bloom 22's toolbar scrim: an svg of one linear gradient and the rect that fills with it, nothing else. */
function isBloom22ToolbarScrim(node: Tree): boolean {
  if (node.tag !== 'svg') return false;
  const tags = tagsOf(node);
  if (!tags.every((tag) => ['svg', 'defs', 'lineargradient', 'stop', 'rect'].includes(tag)))
    return false;
  const found: Tree[] = [];
  const walk = (current: Tree) => {
    found.push(current);
    if (Array.isArray(current.children))
      for (const child of current.children as Tree[]) walk(child);
  };
  walk(node);
  const gradient = found.find((n) => n.tag === 'lineargradient');
  const id = attributesOf(gradient ?? {}).id;
  if (typeof id !== 'string' || !/^bloom-page-header-scrim-.+-gradient$/.test(id)) return false;
  const rects = found.filter((n) => n.tag === 'rect');
  return rects.length === 1 && attributesOf(rects[0] as Tree).fill === `url(#${id})`;
}

/** Bloom 23's top toolbar edge: one empty div the content shows through, masked, with no fill of its own. */
function isTopToolbarEdge(node: Tree): boolean {
  return (
    node.tag === 'div' &&
    attributesOf(node)['data-bloom-optical-edge'] === 'top' &&
    (!Array.isArray(node.children) || node.children.length === 0)
  );
}

export const BLOOM_23_REWRITES: readonly Bloom23Rewrite[] = [
  {
    commit: 'baa0be3ba',
    what: "A title inside the top toolbar's bar aligns to the start (align-self: flex-start), which Bloom 22's did not say",
    platform: 'web',
    key: 'top toolbar title align-self',
    fold(before, after, inside) {
      const css = (node: Tree) => (node.css as Tree | undefined) ?? {};
      if (!inside.some((up) => `${TOOLBAR_TO}-bar` in attributesOf(up))) return undefined;
      if (css(after)['align-self'] !== 'flex-start' || 'align-self' in css(before))
        return undefined;
      return { ...before, css: sortedEntries({ ...css(before), 'align-self': 'flex-start' }) };
    },
  },
  {
    commit: 'baa0be3ba',
    what: "Bloom 22's PageHeader is the TopToolbar: its data-bloom-page-header* attributes are data-bloom-top-toolbar*, with the same values",
    platform: 'web',
    key: 'data-bloom-page-header*',
    fold(before, after) {
      const ours = attributesOf(before);
      const theirs = attributesOf(after);
      const renamed: Tree = { ...ours };
      let any = false;
      for (const [name, value] of Object.entries(ours)) {
        if (name !== TOOLBAR_FROM && !name.startsWith(`${TOOLBAR_FROM}-`)) continue;
        const next = TOOLBAR_TO + name.slice(TOOLBAR_FROM.length);
        if (next in ours || theirs[next] !== value) continue;
        delete renamed[name];
        renamed[next] = value;
        any = true;
      }
      return any ? { ...before, attributes: sortedEntries(renamed) } : undefined;
    },
  },
  {
    commit: 'baa0be3ba',
    what: "The top toolbar is transparent by design: Bloom 22's SVG scrim gradient is gone, and the toolbar's masked optical edge (data-bloom-optical-edge) is drawn in its place",
    platform: 'web',
    key: 'scrim svg replaced by the optical edge',
    fold: (before, after) =>
      isBloom22ToolbarScrim(before) && isTopToolbarEdge(after) ? after : undefined,
  },
];

const label = (change: Bloom23Change) => `${change.commit} ${change.key}`;
const rewriteLabel = (rewrite: Bloom23Rewrite) => `${rewrite.commit} ${rewrite.key}`;

/** The labels of the changes for `platform`, to check each is still met (one per commit and key). */
export function bloom23Labels(platform: Platform): string[] {
  const labels = new Set(BLOOM_23_CHANGES.filter((c) => c.platform === platform).map(label));
  if (platform === 'native') for (const change of nativeOwnerLabels) labels.add(change);
  for (const rewrite of BLOOM_23_REWRITES)
    if (rewrite.platform === platform) labels.add(rewriteLabel(rewrite));
  return [...labels];
}

type Tree = Record<string, unknown>;

/**
 * A value Bloom changed may be an object (a `hitSlop`), so values compare by their JSON with sorted
 * keys: the drawn trees' serializer sorts an object's keys.
 */
function sameValue(a: unknown, b: unknown): boolean {
  return a === b || stableJson(a) === stableJson(b);
}

function stableJson(value: unknown): string {
  return JSON.stringify(value, (_key, inner: unknown) =>
    inner !== null && typeof inner === 'object' && !Array.isArray(inner)
      ? Object.fromEntries(
          Object.entries(inner as Tree).sort(([x], [y]) => (x < y ? -1 : x > y ? 1 : 0)),
        )
      : inner,
  );
}

/**
 * The Bloom 22 tree `before` with each listed change of `platform` that the
 * after tree has at the same place, walked together while both have the same
 * children. Each change met is added to `met`.
 */
export function withBloom23Changes(
  before: unknown,
  after: unknown,
  platform: Platform,
  met: Set<string>,
): unknown {
  const changes = BLOOM_23_CHANGES.filter((c) => c.platform === platform);
  const rewrites = BLOOM_23_REWRITES.filter((r) => r.platform === platform);
  const visit = (b: unknown, a: unknown, inside: readonly Tree[] = []): unknown => {
    if (Array.isArray(b) && Array.isArray(a))
      return b.map((node, i) => (i < a.length ? visit(node, a[i], inside) : node));
    if (b === null || a === null || typeof b !== 'object' || typeof a !== 'object') return b;
    let node = { ...(b as Tree) };
    const other = a as Tree;
    for (const rewrite of rewrites) {
      const folded = rewrite.fold(node, other, inside);
      if (folded === undefined) continue;
      met.add(rewriteLabel(rewrite));
      // A subtree drawn another way is the after tree's whole: nothing below it is compared further.
      if (folded === other) return other;
      node = { ...folded };
    }
    for (const change of changes) {
      if (change.in === 'children') {
        if (sameChildrenBut(node.children, other.children, change)) {
          node.children = other.children;
          met.add(label(change));
        }
        continue;
      }
      const theirs = other[change.in] as Tree | undefined;
      const ours = node[change.in] as Tree | undefined;
      if (change.was !== undefined) {
        // A changed value: the Bloom 22 tree has exactly the old one where the after tree has the new.
        const path = change.key.split('.');
        if (!sameValue(at(theirs, path), change.value) || !sameValue(at(ours, path), change.was))
          continue;
        node[change.in] = replaced(ours, path, change.value);
        met.add(label(change));
        continue;
      }
      if (theirs?.[change.key] !== change.value) continue;
      if (ours !== undefined && change.key in ours) continue;
      node[change.in] = Object.fromEntries(
        Object.entries({ ...ours, [change.key]: change.value }).sort(([x], [y]) =>
          x < y ? -1 : x > y ? 1 : 0,
        ),
      );
      met.add(label(change));
    }
    if (platform === 'native') withNativeOwnerChanges(node, other, met);
    if (Array.isArray(node.children) && Array.isArray(other.children))
      node.children = visit(node.children, other.children, [...inside, other]);
    return node;
  };
  return visit(before, after);
}

/**
 * Whether `before` reads as `change.was` and `after` as `change.value` by the attributes
 * `change.key` names, one entry per child, and every child agrees on everything else (its tag,
 * its other attributes, its CSS, its children) with the before tree's first.
 */
function sameChildrenBut(before: unknown, after: unknown, change: Bloom23Change): boolean {
  if (!Array.isArray(before) || !Array.isArray(after) || before.length === 0) return false;
  const keys = change.key.split(' ');
  const read = (children: Tree[]) =>
    JSON.stringify(children.map((child) => keys.map((key) => (child.attributes as Tree)?.[key])));
  if (read(before) !== JSON.stringify(change.was) || read(after) !== JSON.stringify(change.value))
    return false;
  const rest = (child: Tree) =>
    JSON.stringify({
      ...child,
      attributes: Object.fromEntries(
        Object.entries((child.attributes as Tree) ?? {}).filter(([key]) => !keys.includes(key)),
      ),
    });
  const template = rest(before[0] as Tree);
  return [...before, ...after].every((child) => rest(child as Tree) === template);
}

/** The value at `path` inside `value` (objects and arrays), or undefined. */
function at(value: unknown, path: readonly string[]): unknown {
  let current = value;
  for (const step of path) {
    if (current === null || typeof current !== 'object') return undefined;
    current = (current as Record<string, unknown>)[step];
  }
  return current;
}

/** `value` with `next` at `path`, copying each object or array on the way. */
function replaced(value: unknown, path: readonly string[], next: unknown): Tree {
  const [step, ...rest] = path as [string, ...string[]];
  const copy = (Array.isArray(value) ? [...value] : { ...(value as Tree) }) as Tree;
  copy[step] = rest.length === 0 ? next : replaced(copy[step], rest, next);
  return copy;
}
