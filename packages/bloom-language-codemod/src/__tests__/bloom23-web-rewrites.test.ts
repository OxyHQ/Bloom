/**
 * The web's Bloom 23 rewrites for the toolbar rename (baa0be3ba), as controls: each folds only what it
 * lists, so any other difference between a Bloom 22 toolbar and today's still fails the corpus.
 */
import {
  BLOOM_23_REWRITES,
  bloom23Labels,
  withBloom23Changes,
} from '../../parity/support/bloom-23-changes';

type Tree = Record<string, unknown>;
const node = (tag: string, attributes: Tree = {}, children: Tree[] = [], css: Tree = {}): Tree => ({
  tag,
  attributes,
  css,
  children,
});

const scrim = (id = 'bloom-page-header-scrim-id0-gradient', extra: Tree[] = []): Tree =>
  node('svg', {}, [
    node('defs', {}, [node('lineargradient', { id }, [node('stop', { offset: '0' })])]),
    node('rect', { fill: `url(#${id})` }),
    ...extra,
  ]);
const edge = (children: Tree[] = []): Tree =>
  node('div', { 'data-bloom-optical-edge': 'top' }, children);
const title = (css: Tree): Tree => node('div', {}, [], css);

const before22 = (overrides: { scrimNode?: Tree; density?: string } = {}): Tree =>
  node(
    'div',
    {
      'data-bloom-page-header': '',
      'data-bloom-page-header-density': overrides.density ?? 'default',
    },
    [
      overrides.scrimNode ?? scrim(),
      node('div', { 'data-bloom-page-header-bar': '' }, [title({})]),
    ],
    { 'container-name': 'bloom-page-header' },
  );

const after23 = (titleCss: Tree = { 'align-self': 'flex-start' }): Tree =>
  node(
    'div',
    { 'data-bloom-top-toolbar': '', 'data-bloom-top-toolbar-density': 'default' },
    [edge(), node('div', { 'data-bloom-top-toolbar-bar': '' }, [title(titleCss)])],
    { 'container-name': 'bloom-top-toolbar' },
  );

const fold = (before: Tree, after: Tree) =>
  withBloom23Changes(before, after, 'web', new Set<string>());

describe('the web rewrites of the toolbar rename', () => {
  it('fold a Bloom 22 toolbar into today’s: the names, the scrim, the container and the title', () => {
    const after = after23();
    const met = new Set<string>();
    expect(withBloom23Changes(before22(), after, 'web', met)).toEqual(after);
    for (const rewrite of BLOOM_23_REWRITES)
      expect(met).toContain(`${rewrite.commit} ${rewrite.key}`);
    expect(met).toContain('baa0be3ba container-name');
  });

  it('are all listed for the corpus to check they are still met', () => {
    const labels = bloom23Labels('web');
    for (const rewrite of BLOOM_23_REWRITES)
      expect(labels).toContain(`${rewrite.commit} ${rewrite.key}`);
  });

  it('fold nothing on native', () => {
    const after = after23();
    expect(withBloom23Changes(before22(), after, 'native', new Set<string>())).not.toEqual(after);
  });

  it('keep a renamed attribute to the value the after tree has', () => {
    expect(fold(before22({ density: 'compact' }), after23())).not.toEqual(after23());
  });

  it('do not take any svg for the scrim', () => {
    expect(fold(before22({ scrimNode: scrim('other-id') }), after23())).not.toEqual(after23());
    expect(fold(before22({ scrimNode: scrim(undefined, [node('path')]) }), after23())).not.toEqual(
      after23(),
    );
  });

  it('take the scrim’s place only for the empty optical edge', () => {
    const after = after23();
    (after.children as Tree[])[0] = edge([node('span')]);
    expect(fold(before22(), after)).not.toEqual(after);
    (after.children as Tree[])[0] = node('div', { 'data-bloom-optical-edge': 'bottom' });
    expect(fold(before22(), after)).not.toEqual(after);
  });

  it('allow align-self only on a node inside the toolbar’s bar', () => {
    const outside = node('div', {}, [title({ 'align-self': 'flex-start' })]);
    expect(fold(node('div', {}, [title({})]), outside)).not.toEqual(outside);
    expect(fold(before22(), after23({ 'align-self': 'center' }))).not.toEqual(
      after23({ 'align-self': 'center' }),
    );
  });
});
