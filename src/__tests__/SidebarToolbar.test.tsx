import type React from 'react';
import { useState } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { Sidebar, SidebarItem, SidebarToolbar } from '../sidebar';
import { BloomThemeProvider } from '../theme/BloomThemeProvider';
import { ContextMenu, ContextMenuTrigger } from '../context-menu';
import { pressHost } from './support/press-host';

const scope = (node: React.ReactNode) => (
  <BloomThemeProvider fonts={false}>{node}</BloomThemeProvider>
);
const priorFrame = global.requestAnimationFrame;
const priorCancel = global.cancelAnimationFrame;
beforeAll(() => {
  global.requestAnimationFrame = jest.fn(() => 0);
  global.cancelAnimationFrame = jest.fn();
});
afterAll(() => {
  global.requestAnimationFrame = priorFrame;
  global.cancelAnimationFrame = priorCancel;
});

it('expands controlled search, filters app content, clears it on close and removes adjacent actions from accessibility', () => {
  function Fixture() {
    const [open, setOpen] = useState(false);
    const [query, setQuery] = useState('');
    return (
      <Sidebar
        testID="sidebar"
        showSearch={false}
        showThemeToggle={false}
        topToolbar={
          <SidebarToolbar
            search={{
              open,
              onOpenChange: setOpen,
              value: query,
              onValueChange: setQuery,
              accessibilityLabel: 'Find conversations',
              closeLabel: 'Close search',
            }}
            actions={[
              <Pressable key="new" accessibilityLabel="New conversation">
                <Text>New</Text>
              </Pressable>,
            ]}
          />
        }
        content={<Text>{'Security'.includes(query) ? 'Security' : 'No matches'}</Text>}
      />
    );
  }
  const screen = render(scope(<Fixture />));
  expect(screen.getByLabelText('New conversation')).toBeTruthy();
  pressHost(screen.getByLabelText('Find conversations'));
  expect(screen.queryByLabelText('New conversation')).toBeNull();
  fireEvent.changeText(screen.getByLabelText('Find conversations'), 'missing');
  expect(screen.getByText('No matches')).toBeTruthy();
  pressHost(screen.getByLabelText('Close search'));
  expect(screen.getByText('Security')).toBeTruthy();
  expect(screen.getByLabelText('New conversation')).toBeTruthy();
});

it('keeps a sticky custom top toolbar inside the whole-sidebar scroll and preserves it across collapse', () => {
  const screen = render(
    scope(
      <Sidebar
        testID="nav"
        showSearch={false}
        showThemeToggle={false}
        topToolbar={({ collapsed }) => (
          <Text>{collapsed ? 'Compact top toolbar' : 'Expanded top toolbar'}</Text>
        )}
        content={<Text>Conversation</Text>}
      />,
    ),
  );
  let insideScroll = false;
  for (let node = screen.getByText('Expanded top toolbar').parent; node; node = node.parent)
    if (node.props.testID === 'nav-scroll') insideScroll = true;
  expect(insideScroll).toBe(true);
  expect(screen.queryByLabelText('Collapse sidebar')).toBeNull();
  screen.rerender(
    scope(
      <Sidebar
        testID="nav"
        collapsed
        showSearch={false}
        showThemeToggle={false}
        topToolbar={({ collapsed }) => (
          <Text>{collapsed ? 'Compact top toolbar' : 'Expanded top toolbar'}</Text>
        )}
        content={<Text>Conversation</Text>}
      />,
    ),
  );
  expect(screen.getByText('Compact top toolbar')).toBeTruthy();
  expect(screen.queryByText('Conversation')).toBeNull();
});

it('composes a descriptive avatar row with native context-menu holds while ordinary presses still select it', () => {
  const select = jest.fn();
  const onOpenChange = jest.fn();
  const screen = render(
    scope(
      <ContextMenu onOpenChange={onOpenChange}>
        <ContextMenuTrigger asChild testID="context">
          <SidebarItem
            leading={<Text>Avatar</Text>}
            label="Security"
            description="Last response"
            selectedAppearance="neutral"
            selected
            onPress={select}
          />
        </ContextMenuTrigger>
      </ContextMenu>,
    ),
  );
  pressHost(screen.getByLabelText('Security'));
  expect(select).toHaveBeenCalledTimes(1);
  expect(onOpenChange).not.toHaveBeenCalled();
  const trigger = screen.getByLabelText('Security');
  expect(typeof trigger.props.onLongPress).toBe('function');
  fireEvent(trigger, 'longPress', {
    nativeEvent: { pageX: 20, pageY: 20, touches: [{}] },
  });
  expect(onOpenChange).toHaveBeenCalledWith(true);
  expect(select).toHaveBeenCalledTimes(1);
  expect(screen.getByText('Last response')).toBeTruthy();
});

describe('leaving the search field', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  const open = (initial: string) => {
    const onOpenChange = jest.fn();
    const screen = render(
      scope(
        <SidebarToolbar
          search={{
            open: true,
            onOpenChange,
            value: initial,
            onValueChange: () => {},
            accessibilityLabel: 'Find conversations',
          }}
        />,
      ),
    );
    return { screen, onOpenChange };
  };

  it('closes an empty search when the field loses focus', () => {
    const { screen, onOpenChange } = open('');
    fireEvent(screen.getByLabelText('Find conversations'), 'blur');
    expect(onOpenChange).not.toHaveBeenCalled();
    act(() => jest.advanceTimersByTime(200));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('keeps a search with text open, so the filter it applies is never hidden', () => {
    const { screen, onOpenChange } = open('sec');
    fireEvent(screen.getByLabelText('Find conversations'), 'blur');
    act(() => jest.advanceTimersByTime(200));
    expect(onOpenChange).not.toHaveBeenCalled();
  });
});

describe('the toolbar slot', () => {
  const logo = { icon: <Text>mark</Text>, wordmark: 'Alia' };

  it('sits under the top toolbar: the logo stays, and the toolbar is drawn after it', () => {
    const screen = render(
      scope(
        <Sidebar
          logo={logo}
          showSearch={false}
          showThemeToggle={false}
          toolbar={<Text>tools</Text>}
        />,
      ),
    );
    expect(screen.getByText('Alia')).toBeTruthy();
    expect(screen.getByText('tools')).toBeTruthy();
  });

  it('is what top toolbar replaces: a top toolbar drops the logo row, topToolbar={false} draws none, the toolbar stays', () => {
    const replaced = render(
      scope(
        <Sidebar
          logo={logo}
          topToolbar={<Text>mine</Text>}
          showSearch={false}
          showThemeToggle={false}
          toolbar={<Text>tools</Text>}
        />,
      ),
    );
    expect(replaced.queryByText('Alia')).toBeNull();
    expect(replaced.getByText('mine')).toBeTruthy();
    replaced.unmount();

    const none = render(
      scope(
        <Sidebar
          logo={logo}
          topToolbar={false}
          showSearch={false}
          showThemeToggle={false}
          toolbar={<Text>tools</Text>}
        />,
      ),
    );
    expect(none.queryByText('Alia')).toBeNull();
    expect(none.getByText('tools')).toBeTruthy();
  });
});

describe('the slots', () => {
  const tools = (count: number) =>
    ['Store', 'New'].slice(0, count).map((name) => (
      <Pressable key={name} accessibilityLabel={name}>
        <Text>{name}</Text>
      </Pressable>
    ));
  const search = { open: false, onOpenChange: () => {}, value: '', onValueChange: () => {} };

  // Alia's sidebar passes only "+" (search and "+" are halves); one with the store passes two.
  // A row laid out for three columns put the "+" under the wider search in the first case.
  it.each([
    [0, 244],
    [1, 118],
    [2, 76],
  ])(
    'with %i actions, the row is that many equal slots plus the search, which covers the first (%ipx of 244)',
    (count, share) => {
      const screen = render(
        scope(<SidebarToolbar testID="tools" search={search} actions={tools(count)} />),
      );
      const row = screen.getByTestId('tools-slots');
      expect(String(row.props.className ?? '')).not.toMatch(/grid/);
      const slots = row.children.filter((child) => typeof child !== 'string');
      expect(slots).toHaveLength(count + 1);
      for (const slot of slots) {
        if (typeof slot === 'string') continue;
        expect(StyleSheet.flatten(slot.props.style)).toMatchObject({ flex: 1 });
      }
      fireEvent(screen.getByTestId('tools'), 'layout', {
        nativeEvent: { layout: { x: 0, y: 0, width: 244, height: 36 } },
      });
      expect(StyleSheet.flatten(screen.getByTestId('tools-search').props.style).width).toBe(share);
    },
  );
});
