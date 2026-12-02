/**
 * The feature families (`modifierFamilies`): a view that plays or presents
 * draws through its family's module, which bloomc imports into every module
 * that chains one of its modifiers (`MODIFIER_FAMILY`) and the root loads. A
 * production build never drops one in silence: without its family the view
 * throws, naming the import, in production as in development; with it, it
 * draws.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ReactElement } from 'react';

import { MODIFIER_FAMILY } from '../generated/spec.generated';
import { MOTION_KINDS } from '../render';
import { quietRenderer } from './support/mount';

quietRenderer();

/** The modifiers the suite chains, each a view of its own. */
interface Chain {
  animation(...args: unknown[]): Chain;
  transition(...args: unknown[]): Chain;
  matchedGeometry(...args: unknown[]): Chain;
  onPress(...args: unknown[]): Chain;
  pressScale(...args: unknown[]): Chain;
  contentTransition(...args: unknown[]): Chain;
  alert(...args: unknown[]): Chain;
  confirmationDialog(...args: unknown[]): Chain;
  padding(...args: unknown[]): Chain;
}

type Lang = {
  toElement: (node: unknown) => ReactElement;
  Text: (...runs: unknown[]) => Chain;
  VStack: (...children: unknown[]) => Chain;
  Node: new (kind: string, props: unknown, children: readonly unknown[]) => unknown;
  /** A transition and a namespace, as the motion values make them (they register nothing). */
  opacity: unknown;
  namespace: unknown;
  /** Draws `element` with this registry's React. */
  draw: (element: ReactElement) => void;
};

/** The core alone, in a fresh registry: the renderer, the views, no family loaded (or `families`). */
function core(...families: string[]): Lang {
  let lang: Lang | undefined;
  jest.isolateModules(() => {
    for (const family of families) require(family);
    // This registry's renderer, so it draws with the React the language here was loaded with.
    const { act, create } = require('react-test-renderer');
    lang = {
      toElement: require('../render').toElement,
      Text: require('../primitives').Text,
      VStack: require('../primitives').VStack,
      Node: require('../node').Node,
      opacity: require('../motion/transition').opacity,
      namespace: require('../motion/namespace').transitionNamespace(),
      draw: (element: ReactElement) => {
        act(() => {
          create(element);
        });
      },
    };
  });
  return lang as Lang;
}

const MOTION = '../motion/feature';
const OVERLAYS = '../controls/overlays';
const CONFIRMATION = '../platform/confirmation-feature';

/** A view per family modifier, as an app chains it: each needs its family to draw. */
const VIEWS: readonly (readonly [
  modifier: string,
  family: string,
  view: (lang: Lang) => unknown,
])[] = [
  ['animation', 'motion', ({ VStack }) => VStack().animation('smooth', 1)],
  ['transition', 'motion', ({ VStack, opacity }) => VStack().transition(opacity)],
  [
    'matchedGeometry',
    'motion',
    ({ VStack, namespace }) => VStack().matchedGeometry('hero', namespace),
  ],
  ['contentTransition', 'motion', ({ Text }) => Text('1').contentTransition('numericText')],
  [
    'alert',
    'overlays',
    ({ VStack, Node }) =>
      VStack().alert([true, () => {}], new Node('alert', { title: 'Delete?' }, [])),
  ],
  [
    'confirmationDialog',
    'confirmation-dialog',
    ({ VStack, Node }) =>
      VStack().confirmationDialog(
        [true, () => {}],
        new Node('confirmationDialog', { title: 'Leave?' }, []),
      ),
  ],
];

describe('the feature families', () => {
  it('throw in every environment: no development-only check guards an absent family', () => {
    for (const file of ['families.ts', 'motion/layer.ts', 'controls/draw.ts']) {
      const source = readFileSync(join(__dirname, '..', file), 'utf8');
      expect([file, /__DEV__|NODE_ENV/.test(source)]).toEqual([file, false]);
    }
  });

  it.each(VIEWS)(
    '`.%s()` without its family (%s) throws, naming the import',
    (modifier, family, view) => {
      expect(MODIFIER_FAMILY[modifier]).toBe(family);
      const lang = core();
      expect(() => lang.draw(lang.toElement(view(lang)))).toThrow(
        `\`.${modifier}()\` needs \`import '@oxy.so/bloom-language/${family}'\``,
      );
    },
  );

  it.each(VIEWS)('`.%s()` with its family (%s) draws', (_, family, view) => {
    const module = { motion: MOTION, overlays: OVERLAYS, 'confirmation-dialog': CONFIRMATION }[
      family
    ] as string;
    const lang = core(module);
    expect(() => lang.draw(lang.toElement(view(lang)))).not.toThrow();
  });

  it('a view that plays or presents nothing draws with no family loaded', () => {
    const lang = core();
    expect(() =>
      lang.draw(lang.toElement(lang.VStack(lang.Text('a')).padding('md'))),
    ).not.toThrow();
  });

  it('a press and nothing else that plays draws with no family loaded: the core draws `.pressScale()`', () => {
    expect(MODIFIER_FAMILY.pressScale).toBeUndefined();
    const lang = core();
    const pressed = lang
      .VStack(lang.Text('a'))
      .onPress(() => {})
      .pressScale();
    expect(() => lang.draw(lang.toElement(pressed))).not.toThrow();
    // With anything that plays beside it, it is the motion layer's, and names its import.
    expect(() => lang.draw(lang.toElement(pressed.animation('smooth', 1)))).toThrow(
      "`.animation()` needs `import '@oxy.so/bloom-language/motion'`",
    );
  });

  it('every modifier that moves a node is the motion family’s, but the two that only shape a motion another plays and the press the core draws', () => {
    // `.delay()` and `.anchor()` alone rest still (render.tsx, `restsStill`): they take effect
    // only beside a modifier that plays, which is the family's and brings its import.
    // `.pressScale()` alone is core's (motion/press-scale.tsx); beside one that plays, that one
    // brings the import.
    const NOT_THE_FAMILYS = new Set(['delay', 'anchor', 'pressScale']);
    for (const kind of MOTION_KINDS)
      if (!NOT_THE_FAMILYS.has(kind))
        expect([kind, MODIFIER_FAMILY[kind]]).toEqual([kind, 'motion']);
    // A text's roll plays through the motion layer too.
    expect(MODIFIER_FAMILY.contentTransition).toBe('motion');
  });

  it('every presentation the renderer draws is its family’s', () => {
    for (const kind of ['alert', 'dialog', 'popover', 'fullScreenCover'])
      expect([kind, MODIFIER_FAMILY[kind]]).toEqual([kind, 'overlays']);
    expect(MODIFIER_FAMILY.confirmationDialog).toBe('confirmation-dialog');
  });

  it('the root loads every family, as it always drew them', () => {
    const lang = core('../index');
    for (const [, , view] of VIEWS)
      expect(() => lang.draw(lang.toElement(view(lang)))).not.toThrow();
  });
});
