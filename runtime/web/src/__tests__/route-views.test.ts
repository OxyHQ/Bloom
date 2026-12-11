/** @jest-environment jsdom */

import { $r, $signal, BottomSheet, Button, installRoutes, mount, Text } from '../index';
import {
  $deferred,
  $lazy,
  $lazyView,
  $preload,
  loadRouteViews,
  loadViews,
  preloadViews,
} from '../route-views';
import { m$sheet } from '../sheet';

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

  it('loads an import lazy view never drawn once the page is idle, after the route screens, and one already loaded never again', async () => {
    const order: string[] = [];
    $lazyView('IdleScreen', async () => {
      order.push('screen');
      return { IdleScreen: () => Text('screen') };
    });
    const Sheet = $lazy('IdleSheet', async () => {
      order.push('sheet');
      return { IdleSheet: () => Text('sheet') };
    });
    let drawnLoads = 0;
    const Drawn = $lazy('DrawnSheet', async () => {
      drawnLoads++;
      return { DrawnSheet: () => Text('drawn') };
    });
    await Drawn.preload();
    preloadViews();
    // Nothing loads in the frame the app mounts in.
    expect(order).toEqual([]);
    for (let i = 0; i < 4; i++) await new Promise((resolve) => setTimeout(resolve, 210));
    expect(order).toEqual(['screen', 'sheet']);
    expect(drawnLoads).toBe(1);
    const root = document.getElementById('root')!;
    mount(
      () =>
        $deferred(
          () => Sheet({}),
          () => Text('Loading'),
        ),
      root,
    );
    expect(root.textContent).toBe('sheet');
  });
});

describe('a sheet whose content is a lazy BottomSheet in a Deferred', () => {
  it('shows the placeholder, then the BottomSheet as the sheet itself once its chunk loads', async () => {
    let arrive: (module: Record<string, unknown>) => void = () => {};
    const ShareSheet = $lazy<Record<string, never>>(
      'LazyShareSheet',
      () => new Promise((resolve) => (arrive = resolve)),
    );
    const [open, setOpen] = $signal(true);
    const app = document.body.appendChild(document.createElement('div'));
    const dispose = mount(
      () =>
        m$sheet(
          Button(Text('Share')),
          open,
          (() =>
            $deferred(
              () => ShareSheet({}),
              () => Text('Loading'),
            )) as never,
          $r(() => ({ onDismiss: () => setOpen(false) })),
        ),
      app,
    );
    const root = () => document.querySelector<HTMLElement>('.bl-sheet-root')!;
    expect(root().textContent).toContain('Loading');
    arrive({
      LazyShareSheet: () => BottomSheet(Text('Send to')),
    });
    await settle();
    await settle();
    // The content is the sheet's BottomSheet (its toolbar and grabber), not a template painting nothing inside a plain sheet.
    expect(root().classList.contains('bl-bottom-sheet-root')).toBe(true);
    expect(root().querySelector('.bl-sheet-content')?.textContent).toBe('Send to');
    expect(root().textContent).not.toContain('Loading');
    expect(root().querySelector('template')).toBeNull();
    dispose();
    app.remove();
  });
});
