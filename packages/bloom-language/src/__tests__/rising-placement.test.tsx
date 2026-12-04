import { createElement, useState } from 'react';
import { create } from 'react-test-renderer';

import { act, mount, only, quietRenderer } from './support/mount';
import { Text, VStack } from '../primitives';
import { Node } from '../node';
import { createRisingStore, RisingContext, risingOf, useRisingChrome } from '../rising-chrome';
import { drawScreen } from '../screen-host';
import { view } from '../view';

// A screen's header placement, its Back and its reselect rise from the view it draws, as its title
// and toolbar do: a route whose root is a view (`ProfileWebScreen(…)`, a host around a shared screen)
// gets the overlay header, the Back and the reselect its body's root declares.

jest.mock('../router/screen-top-toolbar', () =>
  jest.requireActual('../router/screen-top-toolbar.tsx'),
);
jest.mock('../router/sheet-host', () => jest.requireActual('../router/sheet-host.tsx'));
jest.mock('../platform/top-toolbar-host', () =>
  jest.requireActual('../platform/top-toolbar-host.tsx'),
);

quietRenderer();

const back = jest.fn();
const reselect = jest.fn();

const Profile = view(function Profile({ loaded }: { loaded: boolean }) {
  return VStack(Text('banner'))
    .topToolbarPlacement(loaded ? 'overlay' : 'inset')
    .onBack(back)
    .onReselect(reselect);
});

/** A host that draws the shared screen with its own slots: its root is the view, not the chrome. */
const Host = view(function Host({ loaded }: { loaded: boolean }) {
  return Profile({ loaded });
});

/** A view's chrome as the drawn view writes it: placement plus a Back. */
function Declares({ onBack }: { onBack: (() => void) | null }) {
  useRisingChrome({ topToolbarPlacement: 'overlay', onBack });
  return null;
}

describe('the chrome that rises from a drawn view', () => {
  it('header placement, Back and reselect reach the screen through views', () => {
    const r = mount(createElement(() => drawScreen(Host({ loaded: true }))));
    const screen = only(r, 'Screen');
    expect(screen.props.topToolbarPlacement).toBe('overlay');
    // They rise through a stable trampoline that calls the view's newest closure.
    screen.props.reselect?.refresh();
    expect(reselect).toHaveBeenCalledTimes(1);
    only(r, 'TopToolbar').props.onBack();
    expect(back).toHaveBeenCalledTimes(1);
  });

  it('follows the view as it changes', () => {
    let set!: (loaded: boolean) => void;
    function Route() {
      const [loaded, setLoaded] = useState(false);
      set = setLoaded;
      return drawScreen(Host({ loaded }));
    }
    const r = mount(createElement(Route));
    expect(only(r, 'Screen').props.topToolbarPlacement).toBe('inset');
    act(() => set(true));
    expect(only(r, 'Screen').props.topToolbarPlacement).toBe('overlay');
  });

  it('the root’s own wins over what rises', () => {
    const own = jest.fn();
    const r = mount(
      createElement(() =>
        drawScreen(Host({ loaded: true }).topToolbarPlacement('inset').onBack(own)),
      ),
    );
    expect(only(r, 'Screen').props.topToolbarPlacement).toBe('inset');
    expect(only(r, 'TopToolbar').props.onBack).toBe(own);
  });

  it('a re-render with a new closure redraws nothing and calls the newest', () => {
    const store = createRisingStore();
    const listener = jest.fn();
    store.subscribe(listener);
    const first = jest.fn();
    const newest = jest.fn();
    const at = (onBack: (() => void) | null) =>
      createElement(RisingContext.Provider, { value: store }, createElement(Declares, { onBack }));
    let r!: ReturnType<typeof create>;
    act(() => {
      r = create(at(first));
    });
    expect(listener).toHaveBeenCalledTimes(1);
    const call = store.snapshot().onBack;
    act(() => r.update(at(newest)));
    expect(listener).toHaveBeenCalledTimes(1);
    expect(store.snapshot().onBack).toBe(call);
    (store.snapshot().onBack as () => void)();
    expect(newest).toHaveBeenCalledTimes(1);
    expect(first).not.toHaveBeenCalled();
    // A hidden Back (`onBack(null)`) still rises as itself.
    act(() => r.update(at(null)));
    expect(listener).toHaveBeenCalledTimes(2);
    expect(store.snapshot().onBack).toBeNull();
  });

  it('an AppLayout’s reselect is its own and does not rise', () => {
    expect(risingOf(new Node('appLayout', {}, []).onReselect(reselect))).toBeUndefined();
  });
});
