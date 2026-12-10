/** @jest-environment jsdom */

import { installRoutes, mount, Text } from '../index';
import { $deferred, $lazy, $lazyView, $preload, loadRouteViews, loadViews } from '../route-views';

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("a web build's route screens, each in a chunk of its own", () => {
  beforeEach(() => {
    document.body.innerHTML = '<div id="root"></div>';
    window.history.replaceState(null, '', '/');
  });

  it('draws a screen whose chunk is loaded as itself, at once', async () => {
    let loads = 0;
    const Screen = $lazyView<{ title: string }>('LoadedScreen', async () => {
      loads++;
      return { LoadedScreen: (props: { title: string }) => Text(props.title) };
    });
    await loadViews(['LoadedScreen', 'NotALazyView']);
    const root = document.getElementById('root')!;
    mount(() => Screen({ title: 'Home' }), root);
    // Drawn in the same frame as the app, nothing in its place first.
    expect(root.textContent).toBe('Home');
    await loadViews(['LoadedScreen']);
    expect(loads).toBe(1);
  });

  it('draws a screen whose chunk is not there yet in its place once it arrives', async () => {
    let arrive: (module: Record<string, unknown>) => void = () => {};
    const Screen = $lazyView<{ title: string }>(
      'LateScreen',
      () => new Promise((resolve) => (arrive = resolve)),
    );
    const root = document.getElementById('root')!;
    mount(() => [Text('before'), Screen({ title: 'Profile' }), Text('after')], root);
    expect(root.textContent).toBe('beforeafter');
    arrive({ LateScreen: (props: { title: string }) => Text(props.title) });
    await settle();
    await settle();
    expect(root.textContent).toBe('beforeProfileafter');
  });

  it("loads the views of the routes the page's address draws, the root's under a pushed screen", async () => {
    installRoutes({
      root: 'home',
      paths: { p: '/p/:id' },
      routes: { home: [], p: [{ label: 'id', type: 'String' }], settings: [] },
      tabs: [],
    });
    const loaded: string[] = [];
    const view = (name: string) =>
      $lazyView(name, async () => {
        loaded.push(name);
        return { [name]: () => Text(name) };
      });
    view('AddressHome');
    view('AddressPost');
    view('AddressSettings');
    window.history.replaceState(null, '', '/p/42');
    await loadRouteViews({
      home: ['AddressHome'],
      p: ['AddressPost'],
      settings: ['AddressSettings'],
    });
    expect(loaded.sort()).toEqual(['AddressHome', 'AddressPost']);
  });

  it('draws a Deferred placeholder until its lazy views load, then the content; preload asks for a module once', async () => {
    let loads = 0;
    let arrive: (module: Record<string, unknown>) => void = () => {};
    const Panel = $lazy<{ title: string }>('Panel', () => {
      loads++;
      return new Promise((resolve) => (arrive = resolve));
    });
    const root = document.getElementById('root')!;
    mount(
      () =>
        $deferred(
          () => Panel({ title: 'Settings' }),
          () => Text('Loading'),
        ),
      root,
    );
    expect(root.textContent).toBe('Loading');
    $preload(Panel);
    expect(loads).toBe(1);
    arrive({ Panel: (props: { title: string }) => Text(props.title) });
    await settle();
    await settle();
    expect(root.textContent).toBe('Settings');
    // Loaded, a Deferred shows its content in the same frame.
    const again = document.createElement('div');
    mount(
      () =>
        $deferred(
          () => Panel({ title: 'Again' }),
          () => Text('Loading'),
        ),
      again,
    );
    expect(again.textContent).toBe('Again');
  });
});
