/**
 * `@oxy.so/bloom-language/screen-host`: a screen's chrome drawn as a Bloom
 * Screen for a navigator that is not expo-router's (the Bloom router). What it
 * reaches imports no expo-router, on any platform: iOS's header asks for it
 * only lazily, in a `try` (its system bar inside expo-router's stack, Bloom's
 * PageHeader without it), as the language's root does. A pushed screen's Back
 * is the navigator's unless the root says its own. Android's files, as a Bloom build
 * draws them, against the stand-ins (support/bloom-router.ts).
 */
import { readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { createElement, useState } from 'react';

import { act, Glyph, hosts, mount, only, quietRenderer } from './support/mount';
import { defineEnvironment, useEnvironment } from '../environment';
import { Button, FAB, Group, Header, Icon, Text, VStack } from '../primitives';
import { drawScreen, ScreenHost } from '../screen-host';
import { inlineView, view } from '../view';

jest.mock('../router/screen-header', () => jest.requireActual('../router/screen-header.tsx'));
jest.mock('../router/sheet-host', () => jest.requireActual('../router/sheet-host.tsx'));
jest.mock('../platform/header-host', () => jest.requireActual('../platform/header-host.tsx'));

quietRenderer();

const SRC = join(__dirname, '..');
const VARIANTS = ['.ios.tsx', '.ios.ts', '.android.tsx', '.android.ts', '.web.tsx', '.web.ts'];

/** Every file a relative specifier names: each platform's variant and the plain file. */
function filesOf(from: string, specifier: string): string[] {
  const base = join(dirname(from), specifier);
  const found: string[] = [];
  for (const candidate of [
    ...VARIANTS.map((suffix) => base + suffix),
    `${base}.tsx`,
    `${base}.ts`,
    ...VARIANTS.map((suffix) => join(base, `index${suffix}`)),
    join(base, 'index.tsx'),
    join(base, 'index.ts'),
  ]) {
    try {
      readFileSync(candidate);
      found.push(candidate);
    } catch {}
  }
  if (found.length === 0)
    throw new Error(`${relative(SRC, from)}: ${specifier} resolves to no file`);
  return found;
}

/**
 * The packages a source file reaches, every platform's files followed (type imports too):
 * `packages` imported, `lazy` asked for with `require()` where a file runs, by the file.
 */
function packagesReached(entry: string) {
  const files = new Set<string>();
  const packages = new Set<string>();
  const lazy = new Map<string, string>();
  const queue = [join(SRC, entry)];
  while (queue.length > 0) {
    const file = queue.pop() as string;
    if (files.has(file)) continue;
    files.add(file);
    const text = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    for (const match of text.matchAll(
      /(?:from\s*|import\s*\(\s*|(require)\s*\(\s*|^\s*import\s+)'([^']+)'/gm,
    )) {
      const specifier = match[2] as string;
      if (specifier.startsWith('.')) queue.push(...filesOf(file, specifier));
      else if (match[1]) lazy.set(specifier, relative(SRC, file));
      else packages.add(specifier);
    }
  }
  return { packages, lazy, files };
}

const isExpoRouter = (name: string) => /(^|\/)expo-router(\/|$)/.test(name);

// A route that draws `Loading()` until its data arrives, then `Edit()`: each is its own component.
const Loading = view(function Loading() {
  const [label] = useState('loading');
  return Text(label).title('Loading');
});
const Edit = view(function Edit() {
  const [label] = useState('editing');
  return Text(label).title('Edit');
});
let ready: (value: boolean) => void = () => {};
function LoadingRoute() {
  const [loaded, setLoaded] = useState(false);
  ready = setLoaded;
  return drawScreen(loaded ? Edit() : Loading(), { throughViews: true });
}

// A view that reads an environment value as it builds its content and title.
const Compact = defineEnvironment('screenHostCompact', false);
const Details = view(function Details() {
  const compact = useEnvironment(Compact);
  return Text(compact ? 'compact' : 'full').title(compact ? 'Compact' : 'Full');
});

describe('@oxy.so/bloom-language/screen-host', () => {
  it('reaches no expo-router, on any platform', () => {
    const { packages, lazy, files } = packagesReached('screen-host.ts');
    // Not vacuous: the host, its iOS bar and the sheets are in the walk.
    for (const file of [
      'router/screen-host.tsx',
      'router/screen-header.ios.tsx',
      'router/sheet-host.ios.tsx',
    ]) {
      expect(files.has(join(SRC, file))).toBe(true);
    }
    expect([...packages].filter(isExpoRouter)).toEqual([]);
    // iOS's system bar, only inside expo-router's stack: asked for in a `try`, PageHeader without it.
    expect([...lazy].filter(([name]) => isExpoRouter(name))).toEqual([
      ['expo-router', 'platform/header-host.ios.tsx'],
      ['expo-router/react-navigation', 'platform/header-host.ios.tsx'],
    ]);
    expect(readFileSync(join(SRC, 'platform/header-host.ios.tsx'), 'utf8')).toMatch(
      /try \{\s*const \{ Stack \} = require\('expo-router'\)/,
    );
    // The walk sees expo-router where it is: the router's own entry.
    expect([...packagesReached('router/index.ts').packages].some(isExpoRouter)).toBe(true);
  });

  it('draws the root’s title and toolbar as Bloom’s Screen and PageHeader', () => {
    const r = mount(
      createElement(() =>
        drawScreen(
          VStack(Text('row'))
            .title('Gallery')
            .toolbar(Button(Icon(Glyph)).label('Add')),
        ),
      ),
    );
    only(r, 'Screen');
    const header = only(r, 'PageHeader');
    expect(header.props).toMatchObject({ title: 'Gallery', presentation: 'floating' });
    expect(header.props.actions).toBeTruthy();
    // No Back of the navigator's: Bloom's own (the provider's, a panel's history) decides.
    expect(header.props.onBack).toBeUndefined();
    expect(hosts(r, 'Text').some((t) => t.props.children === 'row')).toBe(true);
  });

  it('a pushed screen’s header offers the navigator’s Back, unless the root says its own', () => {
    const back = jest.fn();
    const pushed = mount(createElement(ScreenHost, { root: Text('post').title('Post'), back }));
    expect(only(pushed, 'PageHeader').props.onBack).toBe(back);

    const own = jest.fn();
    const r = mount(
      createElement(() => drawScreen(Text('post').title('Post').onBack(own), { back })),
    );
    expect(only(r, 'PageHeader').props.onBack).toBe(own);

    const none = mount(
      createElement(() => drawScreen(Text('post').title('Post').onBack(null), { back })),
    );
    expect(only(none, 'PageHeader').props.onBack).toBeNull();

    // SwiftUI's `.navigationBarBackButtonHidden()`: no Back; `false` leaves the navigator's.
    const hidden = mount(
      createElement(() =>
        drawScreen(Text('post').title('Post').navigationBarBackButtonHidden(), { back }),
      ),
    );
    expect(only(hidden, 'PageHeader').props.onBack).toBeNull();
    const shown = mount(
      createElement(() =>
        drawScreen(Text('post').title('Post').navigationBarBackButtonHidden(false), { back }),
      ),
    );
    expect(only(shown, 'PageHeader').props.onBack).toBe(back);
  });

  it('throughViews: a view’s body’s chrome is the screen’s, its own modifiers after it', () => {
    const back = jest.fn();
    const Post = view(function Post({ id }: { id: string }) {
      const [title] = useState(`Post ${id}`);
      return VStack(Text(id))
        .title(title)
        .toolbar(Button(Icon(Glyph)).label('Share'));
    });
    const r = mount(
      createElement(() => drawScreen(Post({ id: '7' }), { back, throughViews: true })),
    );
    const header = only(r, 'PageHeader');
    expect(header.props).toMatchObject({ title: 'Post 7', onBack: back });
    expect(header.props.actions).toBeTruthy();
    // The view's own modifiers come after its body's.
    const renamed = mount(
      createElement(() => drawScreen(Post({ id: '7' }).title('Renamed'), { throughViews: true })),
    );
    expect(only(renamed, 'PageHeader').props.title).toBe('Renamed');
    // Without it, the view is the Screen's content, and its body's title still rises to the
    // screen (SwiftUI's `navigationTitle` is a preference of any drawn view).
    const plain = mount(createElement(() => drawScreen(Post({ id: '7' }))));
    expect(only(plain, 'PageHeader').props.title).toBe('Post 7');
  });

  it('throughViews: an inlined view’s body’s root is the screen, its screen modifiers too', () => {
    // A view with no state of its own is inlined: its body is built where it is called, so the
    // screen is its body's root, and what only a root says (`.screenKind`) reaches the Screen.
    const Page = inlineView(() => VStack(Text('page')).title('Page').screenKind('canvas'));
    const r = mount(createElement(() => drawScreen(Page(), { throughViews: true })));
    expect(only(r, 'PageHeader').props.title).toBe('Page');
    expect(only(r, 'Screen').props.kind).toBe('canvas');
    const renamed = mount(
      createElement(() => drawScreen(Page().title('Renamed'), { throughViews: true })),
    );
    expect(only(renamed, 'PageHeader').props.title).toBe('Renamed');
  });

  it('throughViews: a route that changes view() draws the new view, with its own state', () => {
    const r = mount(createElement(LoadingRoute));
    const texts = () => hosts(r, 'Text').map((t) => t.props.children);
    expect(texts()).toContain('loading');
    act(() => ready(true));
    expect(texts()).toContain('editing');
    expect(texts()).not.toContain('loading');
    expect(only(r, 'PageHeader').props.title).toBe('Edit');
  });

  it('throughViews: the view’s own .environment() is set where its body reads it', () => {
    const r = mount(
      createElement(() => drawScreen(Details().environment(Compact, true), { throughViews: true })),
    );
    expect(only(r, 'PageHeader').props.title).toBe('Compact');
    expect(hosts(r, 'Text').some((t) => t.props.children === 'compact')).toBe(true);
  });

  it('a pushed screen’s explicit Header, and an undefined .onBack(), offer the navigator’s Back', () => {
    const back = jest.fn();
    const explicit = mount(
      createElement(() => drawScreen(Text('post').header(Header('Details')), { back })),
    );
    expect(only(explicit, 'PageHeader').props.onBack).toBe(back);
    // The Header's own Back, or none, still wins.
    const own = jest.fn();
    const ownBack = mount(
      createElement(() => drawScreen(Text('post').header(Header('Details').onBack(own)), { back })),
    );
    expect(only(ownBack, 'PageHeader').props.onBack).toBe(own);
    const none = mount(
      createElement(() =>
        drawScreen(Text('post').header(Header('Details').onBack(null)), { back }),
      ),
    );
    expect(only(none, 'PageHeader').props.onBack).toBeNull();
    // A composed header whose root passes an optional handler that is undefined.
    const optional = mount(
      createElement(() => drawScreen(Text('post').title('Post').onBack(undefined), { back })),
    );
    expect(only(optional, 'PageHeader').props.onBack).toBe(back);
    // With no navigator's Back, an explicit Header is left as it is (Bloom's own decides).
    const root = mount(createElement(() => drawScreen(Text('post').header(Header('Details')))));
    expect(only(root, 'PageHeader').props.onBack).toBeUndefined();
  });

  it('a drawn view’s title and toolbar rise to the screen, under the root’s own', () => {
    const Detail = view(function Detail({ name }: { name: string }) {
      const [title] = useState(name);
      return VStack(Text(name))
        .title(title)
        .toolbar(Button(Icon(Glyph)).label('Edit'));
    });
    const Inline = inlineView(({ name }: { name: string }) => Text(name).title(`Inline ${name}`));
    // A view deep in the body.
    const deep = mount(
      createElement(() => drawScreen(VStack(Text('top'), VStack(Detail({ name: 'Event' }))))),
    );
    const header = only(deep, 'PageHeader');
    expect(header.props.title).toBe('Event');
    expect(header.props.actions).toBeTruthy();
    // An inlined view's body too.
    const inline = mount(createElement(() => drawScreen(VStack(Inline({ name: 'list' })))));
    expect(only(inline, 'PageHeader').props.title).toBe('Inline list');
    // The root's own wins.
    const own = mount(
      createElement(() => drawScreen(VStack(Detail({ name: 'Event' })).title('Root'))),
    );
    expect(only(own, 'PageHeader').props.title).toBe('Root');
  });

  it('a root Group’s drawn branch gives the screen its footer, floating action, sheet and test id', () => {
    // SwiftUI reads a screen's chrome from any branch: the branch `if canEdit` draws declares them.
    const r = mount(
      createElement(() =>
        drawScreen(
          Group(
            false,
            Text('page')
              .title('Feeds')
              .floatingAction(FAB(Icon(Glyph)).label('Create'))
              .footer(Text('reply'))
              .testID('feeds-screen'),
          ),
        ),
      ),
    );
    const s = only(r, 'Screen');
    expect(s.props.primaryAction).toBeTruthy();
    expect(s.props.bottomBar).toBeTruthy();
    expect(s.props.testID).toBe('feeds-screen');
    // The test id names the screen once: the branch inside it no longer carries it.
    expect(
      r.root.findAll((n) => n.props.testID === 'feeds-screen' && typeof n.type === 'string'),
    ).toHaveLength(1);
    // The root's own still win.
    const own = mount(
      createElement(() => drawScreen(Group(Text('page').testID('branch')).testID('root'))),
    );
    expect(only(own, 'Screen').props.testID).toBe('root');
  });

  it('a root that is its own surface, and null, as screen() draws them', () => {
    const own = mount(
      createElement(() => drawScreen(Text('call').ownScreen(), { back: jest.fn() })),
    );
    expect(hosts(own, 'Screen')).toHaveLength(0);
    expect(hosts(own, 'PageHeader')).toHaveLength(0);
    expect(drawScreen(null)).toBeNull();
  });
});
