/** The web: the route in place (the document scrolls), Bloom's bar and TopToolbar. */
import { createElement } from 'react';

import { Glyph, hosts, mount, only, quietRenderer } from './support/mount';
import { pager } from './support/bloom-router';
import { Text } from '../primitives';
import { AppLayout, layout, Panel, screen, Sheet, Stack, TabView } from '../router';
import { toElement } from '../render';
import { Sidebar } from '../chrome/sidebar';
import { ExpandedPanelContext } from '../router/shell-preference';

jest.mock('../router/stack', () => jest.requireActual('../router/stack.web.tsx'));
jest.mock('../router/tabs', () => jest.requireActual('../router/tabs.tsx'));
jest.mock('../router/bar', () => jest.requireActual('../router/bar.tsx'));
jest.mock('../router/screen-top-toolbar', () =>
  jest.requireActual('../router/screen-top-toolbar.tsx'),
);
jest.mock('../platform/top-toolbar-host', () =>
  jest.requireActual('../platform/top-toolbar-host.tsx'),
);

quietRenderer();

beforeEach(() => {
  pager.pages = [{ name: 'index', href: '/', label: 'Home', icon: Glyph, bar: true }];
  pager.activePage = 'index';
});

describe('the router on the web', () => {
  it('a stack is the route in place, under the shell with Bloom’s bar', () => {
    const App = layout(() =>
      AppLayout(Stack('(tabs)', Sheet('compose'))).primaryAction(Glyph, 'Compose', 'write'),
    );
    const r = mount(createElement(App));
    expect(only(r, 'Slot')).toBeTruthy();
    expect(only(r, 'BottomBar').props.items).toHaveLength(1);
  });

  it('the tabs route in place (Bloom’s web pager), and a screen’s header is TopToolbar', () => {
    expect(only(mount(createElement(layout(() => TabView()))), 'TabPagerLayout')).toBeTruthy();
    const Page = screen(() => Text('a').title('Saved'));
    const r = mount(createElement(Page));
    expect(only(r, 'TopToolbar').props.title).toBe('Saved');
    expect(hosts(r, 'StackScreen')).toHaveLength(0);
  });

  it('a shell view draws its page as a screen in its panel, and the page names the panel that fills the row', () => {
    const page = Text('a').title('Insights').expandedPanel('main');
    const shell = AppLayout(page)
      .shellLayout('feed')
      .shellPresentation('framed')
      .drawer('reveal')
      .gutter('sm')
      .panelGap('none')
      .reserveBottomBarSpace()
      .panels(
        Panel('main').panelRole('main').width(620).bottomToolbar(Text('Sign in')),
        Panel('context', Text('Right bar'))
          .panelRole('context')
          .width(350)
          .sticky()
          .hideBelow(990)
          .panelAppearance('plain')
          .panelChrome('none'),
      );
    const r = mount(toElement(shell));
    const props = only(r, 'AppShell').props;
    expect(props).toMatchObject({
      layout: 'feed',
      presentation: 'framed',
      drawer: 'reveal',
      gutter: 8,
    });
    expect(props.reserveBottomBarSpace).toBe(true);
    expect(props.panelLayout.gap).toBe(0);
    const [main, context] = props.panelLayout.panels;
    expect(main).toMatchObject({ id: 'main', role: 'main', width: 620 });
    expect(main.bottomBar).toBeTruthy();
    expect(context).toMatchObject({
      id: 'context',
      width: 350,
      sticky: true,
      hideBelow: 990,
      appearance: 'plain',
      chrome: 'none',
    });
    // The page is the main panel's screen, its top toolbar its own, and it tells the shell around it
    // which panel fills the row.
    const reported: (string | undefined)[] = [];
    const screen = mount(
      createElement(
        ExpandedPanelContext.Provider,
        { value: (panel: string | undefined) => reported.push(panel) },
        main.content,
      ),
    );
    expect(only(screen, 'TopToolbar').props.title).toBe('Insights');
    expect(reported).toEqual(['main']);
  });

  it("an AppLayout's .sidebar is AppShell's sidebar: its look, and a bottom toolbar of whether it is folded", () => {
    const sidebar = Sidebar()
      .surface('plain')
      .size('md')
      .contentAlignment('center')
      .searchable(false)
      .themeToggle(false)
      .bottomToolbar((collapsed: boolean) => Text(collapsed ? 'In' : 'Sign in'));
    const r = mount(toElement(AppLayout(Text('a')).sidebar(sidebar)));
    const props = only(r, 'AppShell').props.sidebar;
    expect(props).toMatchObject({
      surface: 'plain',
      size: 'md',
      contentAlignment: 'center',
      showSearch: false,
      showThemeToggle: false,
    });
    // Its rows stay the destinations': the sidebar names none of its own.
    expect(props.items).toBeUndefined();
    const folded = mount(<>{props.bottomToolbar({ collapsed: true })}</>);
    expect(hosts(folded, 'Text').map((t) => t.props.children)).toContain('In');
    const open = mount(<>{props.bottomToolbar({ collapsed: false })}</>);
    expect(hosts(open, 'Text').map((t) => t.props.children)).toContain('Sign in');
  });

  it('a bottom toolbar that is a view stays a view', () => {
    const r = mount(toElement(AppLayout(Text('a')).sidebar(Sidebar().bottomToolbar(Text('v1')))));
    const props = only(r, 'AppShell').props.sidebar;
    expect(typeof props.bottomToolbar).not.toBe('function');
    expect(props.bottomToolbar).toBeTruthy();
  });
});
