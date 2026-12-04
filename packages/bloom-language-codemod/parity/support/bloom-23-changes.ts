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

/** Offset and opacity of each stop of Bloom 23's scroll edge, as the DOM spells them. */
const SCROLL_EDGE = Array.from({ length: 17 }, (_, i) => {
  const t = i / 16;
  return [String(t), String(Math.round((1 - t * t * (3 - 2 * t)) * 1e4) / 1e4)] as const;
});
/** Bloom 22's: opaque over 56 of 86.8, then an ease-out. */
const BLOOM_22_SCROLL_EDGE = [
  ['0', '1'],
  ['0.6451612903225806', '1'],
  ['0.7941935483870968', '0.86'],
  ['0.9006451612903226', '0.38'],
  ['1', '0'],
] as const;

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
  {
    commit: '#874',
    what: "A floating web header's scroll edge is one eased fade from its top to just past its foot",
    platform: 'web',
    in: 'children',
    key: 'offset stop-opacity',
    value: SCROLL_EDGE,
    was: BLOOM_22_SCROLL_EDGE,
  },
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
];

const label = (change: Bloom23Change) => `${change.commit} ${change.key}`;

/** The labels of the changes for `platform`, to check each is still met (one per commit and key). */
export function bloom23Labels(platform: Platform): string[] {
  const labels = new Set(BLOOM_23_CHANGES.filter((c) => c.platform === platform).map(label));
  if (platform === 'native') for (const change of nativeOwnerLabels) labels.add(change);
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
  const visit = (b: unknown, a: unknown): unknown => {
    if (Array.isArray(b) && Array.isArray(a))
      return b.map((node, i) => (i < a.length ? visit(node, a[i]) : node));
    if (b === null || a === null || typeof b !== 'object' || typeof a !== 'object') return b;
    const node = { ...(b as Tree) };
    const other = a as Tree;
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
      node.children = visit(node.children, other.children);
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
