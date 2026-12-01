import { createElement, useState } from 'react';

import { act, mount, only, quietRenderer } from './support/mount';
import { Text, VStack } from '../primitives';
import { drawScreen } from '../screen-host';
import { view } from '../view';

// A screen's header placement, its Back and its reselect rise from the view it draws, as its title
// and toolbar do: a route whose root is a view (`ProfileWebScreen(…)`, a host around a shared screen)
// gets the overlay header, the Back and the reselect its body's root declares.

jest.mock('../router/screen-header', () => jest.requireActual('../router/screen-header.tsx'));
jest.mock('../router/sheet-host', () => jest.requireActual('../router/sheet-host.tsx'));
jest.mock('../platform/header-host', () => jest.requireActual('../platform/header-host.tsx'));

quietRenderer();

const back = jest.fn();
const reselect = jest.fn();

const Profile = view(function Profile({ loaded }: { loaded: boolean }) {
  return VStack(Text('banner'))
    .headerPlacement(loaded ? 'overlay' : 'inset')
    .onBack(back)
    .onReselect(reselect);
});

/** A host that draws the shared screen with its own slots: its root is the view, not the chrome. */
const Host = view(function Host({ loaded }: { loaded: boolean }) {
  return Profile({ loaded });
});

describe('the chrome that rises from a drawn view', () => {
  it('header placement, Back and reselect reach the screen through views', () => {
    const r = mount(createElement(() => drawScreen(Host({ loaded: true }))));
    const screen = only(r, 'Screen');
    expect(screen.props.headerPlacement).toBe('overlay');
    expect(screen.props.reselect?.refresh).toBe(reselect);
    expect(only(r, 'PageHeader').props.onBack).toBe(back);
  });

  it('follows the view as it changes', () => {
    let set!: (loaded: boolean) => void;
    function Route() {
      const [loaded, setLoaded] = useState(false);
      set = setLoaded;
      return drawScreen(Host({ loaded }));
    }
    const r = mount(createElement(Route));
    expect(only(r, 'Screen').props.headerPlacement).toBe('inset');
    act(() => set(true));
    expect(only(r, 'Screen').props.headerPlacement).toBe('overlay');
  });

  it('the root’s own wins over what rises', () => {
    const own = jest.fn();
    const r = mount(
      createElement(() => drawScreen(Host({ loaded: true }).headerPlacement('inset').onBack(own))),
    );
    expect(only(r, 'Screen').props.headerPlacement).toBe('inset');
    expect(only(r, 'PageHeader').props.onBack).toBe(own);
  });
});
