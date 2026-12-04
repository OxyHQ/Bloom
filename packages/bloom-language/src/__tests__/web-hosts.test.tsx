/** The web: no glass (Bloom's frosted Surface), Bloom's own menu, Bloom's TopToolbar. */
import { useState } from 'react';
import { LIGHT, withAlpha } from './support/bloom-theme';
import { act, Glyph, hosts, mount, only, quietRenderer } from './support/mount';
import {
  BottomBar,
  Tab,
  Button,
  Divider,
  FAB,
  TopToolbar,
  Icon,
  Item,
  Menu,
  Section,
  Submenu,
  Text,
} from '../primitives';
import { Search } from '../controls/inputs';
import { clear } from '../glass';
import { toElement } from '../render';

jest.mock('react-native', () => ({
  ...jest.requireActual('react-native'),
  Platform: { OS: 'web', select: <T,>(spec: { web?: T; default?: T }) => spec.web ?? spec.default },
}));
jest.mock('../platform/glass-host', () => jest.requireActual('../platform/glass-host.web'));
jest.mock('../platform/menu-host', () => jest.requireActual('../platform/menu-host.web'));

quietRenderer();

describe('glass on the web is Bloom’s frosted Surface', () => {
  it('a Button on glass: the Surface draws its fill, tinted with its tone; the button keeps its ink', () => {
    const r = mount(toElement(Button(Icon(Glyph)).shape('circle').glass()));
    // Opaque: Surface paints it at its 72% over the frost, so the frost shows through it.
    expect(only(r, 'Surface').props.fill).toBe(LIGHT.primary);
    expect(only(r, 'BloomButton').props.material).toBe('shared');
  });

  it('a Button on glass is 36 (md) under a fine pointer and 44 (lg) under a finger', () => {
    const coarse = { matches: false };
    const listeners = new Set<() => void>();
    const matchMedia = jest.fn(() => ({
      get matches() {
        return coarse.matches;
      },
      addEventListener: (_: string, l: () => void) => listeners.add(l),
      removeEventListener: (_: string, l: () => void) => listeners.delete(l),
    }));
    // The tests run in Node: a browser's `window`, with its pointer query.
    const global = globalThis as { window?: unknown };
    const saved = global.window;
    global.window = { matchMedia };
    try {
      const r = mount(toElement(Button(Text('Done')).glass()));
      expect(only(r, 'BloomButton').props.size).toBe('md');
      expect(matchMedia).toHaveBeenCalledWith('(pointer: coarse)');
      // A touchscreen attached: the button follows the input device.
      act(() => {
        coarse.matches = true;
        for (const l of listeners) l();
      });
      expect(only(r, 'BloomButton').props.size).toBe('lg');
    } finally {
      global.window = saved;
    }
  });

  it('a FAB: on its Surface, tinted from a role at a named transparency', () => {
    const r = mount(toElement(FAB(Icon(Glyph)).glass(clear.tint('primary', 'subtle'))));
    expect(only(r, 'Surface').props).toMatchObject({ sheen: false });
    // Bloom's withAlpha, as an app writes it: Surface computes its material from it.
    expect(only(r, 'Surface').props.fill).toBe(withAlpha(LIGHT.primary as string, 0.24));
  });

  it('a FAB with no glass of its own is a squircle on the tinted frost', () => {
    const r = mount(toElement(FAB(Icon(Glyph))));
    expect(only(r, 'BloomFab').props.shape).toBe('squircle');
    expect(only(r, 'Surface').props).toMatchObject({ radius: 14, cornerCurve: 'smooth' });
    expect(only(r, 'Surface').props.fill).toBe(LIGHT.primary);
  });

  it('a paint that is a CSS variable (Bloom’s prepaint) is mixed by the browser', () => {
    const prepainted = { ...LIGHT, primary: 'var(--bloom-paint-primary)' };
    const r = mount(toElement(FAB(Icon(Glyph)).glass(clear.tint('primary', 'subtle'))), prepainted);
    // The mix is the ink sheet's custom property, a var() react-native-web keeps in a style.
    expect(only(r, 'Surface').props.fill).toBe('var(--bl-bloom-paint-primary-24)');
  });
});

describe('the menu is Bloom’s menu', () => {
  it('its content mounts only while open; rows are Bloom’s rows', () => {
    const toggle = jest.fn();
    const r = mount(
      toElement(
        Menu(
          Button(Text('More')).style('plain'),
          Item('Pin').checked(false).onPress(toggle),
          Divider(),
          Section(Item('Delete').icon(Glyph).destructive()).title('Danger'),
          Submenu('Share', Item('Link')),
        ).label('Post options'),
      ),
    );
    const menu = only(r, 'DropdownMenu');
    expect(only(r, 'DropdownMenuTrigger').props).toMatchObject({
      asChild: true,
      label: 'Post options',
    });
    expect(hosts(r, 'DropdownMenuContent')).toHaveLength(0);
    act(() => menu.props.onOpenChange(true));
    expect(hosts(r, 'DropdownMenuContent')).toHaveLength(1);
    act(() => only(r, 'DropdownMenuCheckboxItem').props.onCheckedChange(true));
    expect(toggle).toHaveBeenCalledTimes(1);
    const items = hosts(r, 'DropdownMenuItem').map((item) => [
      item.props.children,
      item.props.variant,
    ]);
    expect(items).toEqual([
      ['Delete', 'destructive'],
      ['Link', 'default'],
    ]);
    expect(only(r, 'DropdownMenuLabel').props.children).toBe('Danger');
    expect(hosts(r, 'DropdownMenuSeparator')).toHaveLength(2);
    expect(only(r, 'DropdownMenuSubTrigger').props.children).toBe('Share');
  });
});

describe('the header is Bloom’s TopToolbar', () => {
  it('a large title, its toolbar and how it meets the scrolled content', () => {
    const r = mount(
      toElement(
        TopToolbar('Home')
          .titleDisplay('large')
          .toolbar(Button(Icon(Glyph)).shape('circle'))
          .onBack(null)
          .scrollEdge('always')
          .presentation('bar'),
      ),
    );
    const header = only(r, 'TopToolbar');
    expect(header.props).toMatchObject({
      title: 'Home',
      titleVariant: 'title-1-bold',
      onBack: null,
      scrim: 'always',
      presentation: 'bar',
    });
    expect(header.props.actions).toHaveLength(1);
  });

  it('passes an optional leading button and the Search control to the TopToolbar search slot', () => {
    const draft: [string, (text: string) => void] = ['', jest.fn()];
    const screen = (show: boolean) =>
      toElement(
        TopToolbar('Agents')
          .toolbarLeading(show && Button(Text('Menu')))
          .search(Search(draft).collapsible().placeholder('Find')),
      );
    const tree = mount(screen(true));
    const header = only(tree, 'TopToolbar');
    expect(header.props.title).toBe('Agents');
    expect(header.props.search).toBeTruthy();
    expect(header.props.leading).toBeTruthy();
    expect(header.props.actions).toBeUndefined();
  });

  it('toolbar items keep their keys, a menu among them too', () => {
    const r = mount(
      toElement(
        TopToolbar('Home').toolbar(
          Button(Icon(Glyph)).shape('circle').label('Search'),
          Menu(Icon(Glyph), Item('Copy')).label('More'),
        ),
      ),
    );
    const keys = (only(r, 'TopToolbar').props.actions as { key: string | null }[]).map(
      (a) => a.key,
    );
    expect(keys).toEqual(['0', '1']);
  });
});

describe('a contextual BottomBar action', () => {
  it('switches the bar action and its callback when its destination changes', () => {
    const create = jest.fn();
    const markRead = jest.fn();
    function ContextBar() {
      const [selected, select] = useState('home');
      return toElement(
        BottomBar(Tab('Home', Glyph).id('home'), Tab('Alerts', Glyph).id('alerts'))
          .selection([selected, select])
          .action(
            selected === 'alerts'
              ? FAB(Icon(Glyph)).label('Mark read').onPress(markRead)
              : FAB(Icon(Glyph)).label('Create').onPress(create),
          ),
      );
    }
    const tree = mount(<ContextBar />);
    const bar = only(tree, 'BottomBar');
    const current = () => only(mount(bar.props.action), 'BloomFab');
    expect(current().props.accessibilityLabel).toBe('Create');
    const createButton = current();
    act(() => createButton.props.onPress());
    act(() => bar.props.onValueChange('alerts'));
    expect(only(tree, 'BottomBar')).toBe(bar);
    expect(current().props.accessibilityLabel).toBe('Mark read');
    const markReadButton = current();
    act(() => markReadButton.props.onPress());
    expect(create).toHaveBeenCalledTimes(1);
    expect(markRead).toHaveBeenCalledTimes(1);
  });
});
