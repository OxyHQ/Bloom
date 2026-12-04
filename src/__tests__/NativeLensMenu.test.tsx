/**
 * The menus present as the native lens menu where the platform has it: their rows are read as
 * data and handed to the native view, which draws them. The native view is a stub here; what is
 * checked is what React tells it, and that a menu outside the vocabulary keeps its sheet.
 */
import { useEffect, useImperativeHandle, useState } from 'react';
import type React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { tintedMenuSurface } from '../floating/menu-surface-tint';
import { SurfacePaint } from '../surface/SurfacePaint';
import { Button } from '../button/Button';
import { PageHeader } from '../page-header/PageHeader';
import { BlurIsland } from '../blur';
import { TabBar, TabBarButton } from '../tab-bar';
import { RiSearchLine } from '../icons/remix/RiSearchLine';
import { RiFilterLine } from '../icons/remix/RiFilterLine';
import { Surface } from '../surface/Surface';
import { PermissionMenu } from '../composer-panel/PermissionMenu';
import { AddMenu } from '../composer-panel/AddMenu';
import { ComposerDropdownContext } from '../composer-panel/context';
import { resolveComposerPalette } from '../composer-panel/shared';
import { useTheme } from '../theme/use-theme';
import * as Dropdown from '../dropdown-menu';
import { lensRows } from '../lens/rows';
import { parseMenuContent } from '../lens/menu/utils/parse-menu-content.util';
import { ComposerPopover } from '../composer-panel/ComposerPopover';
import { BlurWindow } from '../blur';
import { act, fireEvent, render } from '@testing-library/react-native';

import { BloomThemeProvider } from '../theme';
import { MessageContextMenu } from '../chat-composer/MessageContextMenu';
import { lens } from './lens-stub';
import { ConversationSidebar } from '../conversation-sidebar';
import { LENS_FROST } from '../floating/lens/lens-frost';
import { LensMaterialProvider } from '../floating/lens/lens-material';
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  ContextMenuTrigger,
} from '../context-menu/ContextMenu';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '../dropdown-menu/DropdownMenu';
import { Select, SelectContent, SelectItem, SelectTrigger } from '../select/Select';
import { LENS_FILL_TINT } from '../floating/lens/lens-tint';

jest.mock('../floating/lens/native-lens', () => {
  const { stubLens } = jest.requireActual('./lens-stub');
  return {
    ...jest.requireActual('../floating/lens/native-lens'),
    getNativeLens: () => stubLens,
    useInLensBase: stubLens.useInLensBase,
    useLensBaseMenu: stubLens.useLensBaseMenu,
  };
});

/** What the native view was last given. */
const props = () => lens.last;

function wrap(ui: React.ReactElement) {
  return render(
    <BloomThemeProvider mode="light" colorPreset="teal">
      {ui}
    </BloomThemeProvider>,
  );
}

beforeEach(() => {
  lens.reset();
});

describe('DropdownMenu as the native lens menu', () => {
  it('gives the overflow button its own morph inside a message long-press trigger', () => {
    const screen = wrap(
      <ContextMenu>
        <ContextMenuTrigger>
          <Text>Message body</Text>
          <MessageContextMenu items={[{ id: 'copy', label: 'Copy text' }]}>
            <Text>More actions</Text>
          </MessageContextMenu>
        </ContextMenuTrigger>
        <ContextMenuContent>
          <ContextMenuItem>Long press</ContextMenuItem>
        </ContextMenuContent>
      </ContextMenu>,
    );
    const bases = screen.getAllByTestId('native-lens');
    expect(bases).toHaveLength(2);
    expect(bases[1]).toHaveTextContent('More actions');
    expect(bases[1]).not.toHaveTextContent('Message body');
  });

  it('keeps message reactions, shortcuts and actions in the same anchored native menu', () => {
    const select = jest.fn();
    const react = jest.fn();
    wrap(
      <MessageContextMenu
        items={[{ id: 'copy', label: 'Copy', shortcut: '⌘C' }]}
        reactions={['👍', '❤️']}
        selectedReaction="❤️"
        onSelect={select}
        onSelectReaction={react}
      >
        <Text>More actions</Text>
      </MessageContextMenu>,
    );
    const items = props()?.items ?? [];
    expect(items.map((row) => row.title)).toEqual(['Quick reactions', 'Copy']);
    expect(items[0]?.items?.map((row) => [row.title, row.checked])).toEqual([
      ['👍', false],
      ['❤️', true],
    ]);
    act(() => props()?.onItemSelect({ nativeEvent: { id: items[0]?.items?.[0]?.id ?? '' } }));
    expect(react).toHaveBeenCalledWith('👍');
    act(() => props()?.onItemSelect({ nativeEvent: { id: items[1]?.id ?? '' } }));
    expect(select).toHaveBeenCalledWith('copy', expect.objectContaining({ label: 'Copy' }));
  });

  it('hands its rows to the native view, sub-menu included', () => {
    const onShare = jest.fn();
    const screen = wrap(
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Text>Open</Text>
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuLabel>View as</DropdownMenuLabel>
          <DropdownMenuRadioGroup value="grid" onValueChange={() => {}}>
            <DropdownMenuRadioItem value="grid">Grid</DropdownMenuRadioItem>
            <DropdownMenuRadioItem value="list">List</DropdownMenuRadioItem>
          </DropdownMenuRadioGroup>
          <DropdownMenuSeparator />
          <DropdownMenuCheckboxItem checked onCheckedChange={() => {}}>
            Pinned
          </DropdownMenuCheckboxItem>
          <DropdownMenuItem variant="destructive" onPress={onShare}>
            Delete
          </DropdownMenuItem>
          <DropdownMenuSub>
            <DropdownMenuSubTrigger>Send to</DropdownMenuSubTrigger>
            <DropdownMenuSubContent>
              <DropdownMenuItem>Mail</DropdownMenuItem>
            </DropdownMenuSubContent>
          </DropdownMenuSub>
        </DropdownMenuContent>
      </DropdownMenu>,
    );
    expect(screen.getByTestId('native-lens')).toBeTruthy();
    const items = props()?.items ?? [];
    expect(items.map((item) => item.title)).toEqual([
      'View as',
      'Grid',
      'List',
      '',
      'Pinned',
      'Delete',
      'Send to',
    ]);
    expect(items[1]).toMatchObject({ checked: true });
    expect(items[2]).toMatchObject({ checked: false });
    expect(items[5]).toMatchObject({ destructive: true });
    expect(items[6]?.items?.map((item) => item.title)).toEqual(['Mail']);
    act(() => props()?.onItemSelect?.({ nativeEvent: { id: items[5]?.id ?? '', index: 5 } }));
    expect(onShare).toHaveBeenCalledTimes(1);
  });

  it('is mounted with its trigger and opens natively: one call to the engine, no remount', () => {
    const screen = wrap(
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Text>Open</Text>
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuItem>Share</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>,
    );
    expect(props()).toMatchObject({ fontFamily: 'Inter' });
    // Bloom's colours and frost on the engine's own glass: the panel at its transparency and
    // frosted as a menu (Liquid Glass grown large), a plain trigger morphing out of untinted glass
    // frosted as a control.
    expect(props()?.config?.tintOpacity).toBeUndefined();
    expect(props()?.config?.blur).toBe(LENS_FROST.panel);
    expect(props()?.triggerConfig).toEqual({ blur: LENS_FROST.control });
    expect(props()?.items.map((item) => item.title)).toEqual(['Share']);
    fireEvent.press(screen.getByText('Open'));
    expect(lens.handle.open).toHaveBeenCalledTimes(1);
    expect(lens.mounts).toBe(1);
  });

  it('opens the real sidebar creation menu with each title, hint and action intact', () => {
    const chat = jest.fn();
    const team = jest.fn();
    const view = wrap(
      <ConversationSidebar
        conversations={[]}
        onSelect={() => {}}
        createOptions={[
          { key: 'chat', label: 'New chat', description: 'Talk to Alia', onPress: chat },
          { key: 'team', label: 'Build your team', onPress: team },
        ]}
      />,
    );
    const items = props()?.items ?? [];
    expect(items.map(({ title, subtitle }) => [title, subtitle])).toEqual([
      ['New chat', 'Talk to Alia'],
      ['Build your team', undefined],
    ]);
    fireEvent.press(view.getByLabelText('Create bot or chat'));
    expect(lens.handle.open).toHaveBeenCalledTimes(1);
    act(() => props()?.onItemSelect({ nativeEvent: { id: items[1]!.id, index: 1 } }));
    expect(team).toHaveBeenCalledTimes(1);
    expect(chat).not.toHaveBeenCalled();
  });

  it('keeps its sheet when a row leaves the vocabulary', () => {
    wrap(
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Text>Open</Text>
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuItem>
            <Text>Not a plain title</Text>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>,
    );
    expect(props()).toBeUndefined();
  });
});

describe('a lens trigger', () => {
  it('is a lens base tinted with its tone (the base takes the menu back as the upstream trigger)', () => {
    wrap(
      <DropdownMenu>
        <DropdownMenuTrigger asChild lensTone="primary">
          <Text>Open</Text>
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuItem>Share</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>,
    );
    expect(props()?.lens).toBe(true);
    expect(props()?.triggerConfig).toMatchObject({ tintOpacity: LENS_FILL_TINT });
    expect(LENS_FILL_TINT).toBe(0.8);
  });
});

describe.each([false, true])('the composer add trigger (attachment disc %s)', (disc) => {
  it('gives the native menu its actual artwork, grouped actions and selectable submenus', () => {
    const choose = jest.fn();
    const groups = [
      {
        label: 'Attach',
        rows: [
          { id: 'photo', label: 'Photos', icon: RiSearchLine },
          { id: 'file', label: 'Files', disabled: true },
        ],
      },
      {
        label: 'Tools',
        rows: [{ id: 'search', label: 'Research', description: 'Search the web', checked: false }],
      },
      {
        label: 'Apps',
        submenu: true,
        icon: RiFilterLine,
        rows: [
          {
            id: 'calendar',
            label: 'Calendar',
            checked: true,
            image: <View testID="connector-image" />,
          },
        ],
      },
    ];
    function ComposerMenu() {
      const palette = resolveComposerPalette(useTheme());
      return (
        <ComposerDropdownContext.Provider value={Dropdown}>
          <AddMenu
            attachmentDisc={disc}
            groups={groups}
            onSelect={choose}
            palette={palette}
            labels={{ add: 'Add', addMenu: 'Add to the message' }}
            testID="attachments"
          />
        </ComposerDropdownContext.Provider>
      );
    }
    const screen = wrap(<ComposerMenu />);
    expect(screen.getByTestId('native-lens')).toBeTruthy();
    fireEvent.press(screen.getByLabelText('Add'));
    expect(lens.handle.open).toHaveBeenCalledTimes(1);
    const { items, icons, handlers } = parseMenuContent({ children: lensRows(lens.rows) }, 'light');
    expect(items.map((item) => item.title)).toEqual([
      'Attach',
      'Photos',
      'Files',
      '',
      'Tools',
      'Research',
      '',
      'Apps',
    ]);
    expect(items[2]).toMatchObject({ disabled: true });
    expect(items[5]).toMatchObject({ subtitle: 'Search the web', checked: false });
    const app = items[7]?.items?.[0];
    expect(app).toMatchObject({ title: 'Calendar', checked: true });
    expect(icons).toHaveLength(3);
    expect(icons[items[1]?.iconSlot ?? -1]).toMatchObject({ type: RiSearchLine });
    expect(icons[items[7]?.iconSlot ?? -1]).toMatchObject({ type: RiFilterLine });
    expect(icons[app?.iconSlot ?? -1]).toMatchObject({
      props: { children: { props: { testID: 'connector-image' } } },
    });
    act(() => {
      handlers[items[1]?.id ?? '']?.();
      handlers[items[5]?.id ?? '']?.();
      handlers[app?.id ?? '']?.();
    });
    expect(choose.mock.calls).toEqual([['photo'], ['search'], ['calendar']]);
    expect(screen.queryByTestId('attachments-panel')).toBeNull();
  });
});

it('opens the composer permission modes in the same native menu and delivers radio actions', () => {
  const choose = jest.fn();
  const learnMore = jest.fn();
  function Modes() {
    const palette = resolveComposerPalette(useTheme());
    return (
      <ComposerDropdownContext.Provider value={Dropdown}>
        <PermissionMenu
          permissions={[
            { id: 'ask', label: 'Ask', description: 'Ask first', icon: RiSearchLine },
            { id: 'allow', label: 'Allow', description: 'Allow tools', icon: RiFilterLine },
          ]}
          labels={{ permissions: 'Permissions', permissionMode: 'Mode', learnMore: 'Learn more' }}
          onChange={choose}
          onLearnMore={learnMore}
          palette={palette}
          testID="modes"
        />
      </ComposerDropdownContext.Provider>
    );
  }
  const screen = wrap(<Modes />);
  fireEvent.press(screen.getByTestId('modes'));
  expect(lens.handle.open).toHaveBeenCalledTimes(1);
  const { items, handlers } = parseMenuContent({ children: lensRows(lens.rows) }, 'light');
  expect(items.map((item) => item.title)).toEqual(['Mode', 'Ask', 'Allow', '', 'Learn more']);
  expect(items[1]).toMatchObject({ checked: true, subtitle: 'Ask first' });
  expect(items[4]).toMatchObject({ keepOpen: true });
  act(() => handlers[items[2]!.id]?.());
  act(() => handlers[items[4]!.id]?.());
  expect(choose).toHaveBeenCalledWith('allow');
  expect(learnMore).toHaveBeenCalledTimes(1);
});

describe('a DropdownMenu whose rows a component of its own renders, only while it is open', () => {
  it('mounts the native view with its trigger, with no rows; the rows open it as they arrive', () => {
    const onDelete = jest.fn();
    const screen = wrap(<Menu onDelete={onDelete} />);
    expect(screen.getByTestId('native-lens')).toBeTruthy();
    expect(props()?.items).toEqual([]);
    expect(lens.handle.open).not.toHaveBeenCalled();

    fireEvent.press(screen.getByText('Open'));
    // The same base, given its rows: it opens with them.
    expect(lens.mounts).toBe(1);
    expect(lens.handle.open).toHaveBeenCalledTimes(1);
    const items = props()?.items ?? [];
    expect(items.map((item) => item.title)).toEqual(['Share', '', 'Delete']);
    act(() => props()?.onItemSelect?.({ nativeEvent: { id: items[2]?.id ?? '', index: 2 } }));
    expect(onDelete).toHaveBeenCalledTimes(1);
  });

  it('keeps the rows until the native menu has finished closing, then opens again from the same base', () => {
    const screen = wrap(<Menu onDelete={() => {}} />);
    fireEvent.press(screen.getByText('Open'));
    act(() => props()?.onMenuOpenChange?.({ nativeEvent: { open: true } }));
    // The native menu starts closing: the owner unmounts its rows, the motion goes on.
    act(() => props()?.onMenuOpenChange?.({ nativeEvent: { open: false } }));
    expect(props()?.items).toHaveLength(3);
    act(() => props()?.onMenuClosed?.());
    // Opened again: the same base, its rows again.
    fireEvent.press(screen.getByText('Open'));
    expect(props()?.items).toHaveLength(3);
    expect(lens.handle.open).toHaveBeenCalledTimes(2);
    expect(lens.mounts).toBe(1);
  });

  it('keeps its sheet when those rows leave the vocabulary', () => {
    wrap(
      <DropdownMenu defaultOpen>
        <DropdownMenuTrigger asChild>
          <Text>Open</Text>
        </DropdownMenuTrigger>
        <OwnContent>
          <Wrapped />
        </OwnContent>
      </DropdownMenu>,
    );
    // The base around the trigger is given no rows: the sheet draws them.
    expect(props()?.items).toEqual([]);
  });
});

// The owner's component: what a feed row's menu is, so a closed menu does no row work.
function Rows({ onDelete }: { onDelete: () => void }) {
  return (
    <DropdownMenuContent>
      <DropdownMenuItem>Share</DropdownMenuItem>
      <DropdownMenuSeparator />
      <DropdownMenuItem variant="destructive" onPress={onDelete}>
        Delete
      </DropdownMenuItem>
    </DropdownMenuContent>
  );
}

function Menu({ onDelete }: { onDelete: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>
        <Text>Open</Text>
      </DropdownMenuTrigger>
      {open ? <Rows onDelete={onDelete} /> : null}
    </DropdownMenu>
  );
}

function Wrapped() {
  return <DropdownMenuItem>Wrapped</DropdownMenuItem>;
}

function OwnContent({ children }: { children: React.ReactNode }) {
  return <DropdownMenuContent>{children}</DropdownMenuContent>;
}

describe('a Button as the trigger of a lens menu', () => {
  it('carries a button’s custom tint into the expanded native glass', () => {
    function menu(fill?: string, override?: string) {
      return (
        <DropdownMenu>
          <DropdownMenuTrigger asChild lens="surface" lensTint={override}>
            <Button appearance="solid" tone="neutral" fill={fill}>
              Create
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent>
            <DropdownMenuItem>New chat</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      );
    }
    const neutral = wrap(menu());
    const base = props()?.config?.tintColor;
    if (typeof base !== 'string') throw new Error('Expected the native menu to receive a tint');
    neutral.unmount();

    const colored = wrap(menu('#e12475'));
    expect(props()?.config?.tintColor).toBe(tintedMenuSurface(base, '#e12475'));
    expect(props()?.config?.tintColor).not.toBe(base);
    colored.unmount();

    wrap(menu('#e12475', '#419af0'));
    expect(props()?.config?.tintColor).toBe(tintedMenuSurface(base, '#419af0'));
  });

  it('tells the menu its fill and radius, so the menu morphs out of that shape', () => {
    wrap(
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button style={{ borderRadius: 14 }}>Open</Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuItem>One</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>,
    );
    expect(props()?.cornerRadius).toBe(14);
    expect(props()?.triggerConfig?.tintColor).toMatch(/^(#|rgb)/);
  });
});

describe('ContextMenu as the native lens menu', () => {
  it('hands its rows to the native view', () => {
    wrap(
      <ContextMenu>
        <ContextMenuTrigger>
          <Text>Card</Text>
        </ContextMenuTrigger>
        <ContextMenuContent>
          <ContextMenuItem>Copy</ContextMenuItem>
          <ContextMenuItem>Paste</ContextMenuItem>
          <ContextMenuSub>
            <ContextMenuSubTrigger>Share</ContextMenuSubTrigger>
            <ContextMenuSubContent>
              <ContextMenuItem>Mail</ContextMenuItem>
            </ContextMenuSubContent>
          </ContextMenuSub>
          <ContextMenuSeparator />
        </ContextMenuContent>
      </ContextMenu>,
    );
    expect(props()?.items.map((item) => item.title)).toEqual(['Copy', 'Paste', 'Share', '']);
  });
});

describe('Select as the native lens menu', () => {
  const FRUITS = [
    { value: 'apple', label: 'Apple' },
    { value: 'pear', label: 'Pear' },
  ];

  it('hands its options to the native view and chooses through it', () => {
    const onValueChange = jest.fn();
    wrap(
      <Select value="apple" onValueChange={onValueChange}>
        <SelectTrigger label="Fruit">
          <Text>Fruit</Text>
        </SelectTrigger>
        <SelectContent
          items={FRUITS}
          renderItem={(item) => (
            <SelectItem value={item.value} label={item.label}>
              {item.label}
            </SelectItem>
          )}
        />
      </Select>,
    );
    const items = props()?.items ?? [];
    expect(items.map((item) => [item.title, item.checked])).toEqual([
      ['Apple', true],
      ['Pear', false],
    ]);
    act(() => props()?.onItemSelect?.({ nativeEvent: { id: items[1]?.id ?? '', index: 1 } }));
    expect(onValueChange).toHaveBeenCalledWith('pear');
  });
});

describe('a ButtonGroup with the lens material', () => {
  it('is drawn by the native lens, and its items still press', () => {
    const onPress = jest.fn();
    const screen = wrap(
      <Button.Group material="lens" accessibilityLabel="Actions">
        <Button onPress={onPress}>Share</Button>
      </Button.Group>,
    );
    expect(screen.getByTestId('native-lens')).toBeTruthy();
    expect(props()?.items).toEqual([]);
    expect(screen.getByLabelText('Actions')).toBeTruthy();
    act(() => screen.getByText('Share').props.onPress?.());
  });

  it('is one base: a menu opened from an item grows out of the group, and its buttons draw no lens', () => {
    const screen = wrap(
      <Button.Group material="lens" accessibilityLabel="Actions">
        <Button material="lens">Share</Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Text>More</Text>
          </DropdownMenuTrigger>
          <DropdownMenuContent>
            <DropdownMenuItem>Copy</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </Button.Group>,
    );
    // One native view: the group's base, holding the menu's rows.
    expect(screen.getAllByTestId('native-lens')).toHaveLength(1);
    expect(props()?.items.map((item) => item.title)).toEqual(['Copy']);
    fireEvent.press(screen.getByText('More'));
    expect(lens.handle.open).toHaveBeenCalledTimes(1);
  });

  it('is the lens without the prop too, drawn in its place against the surface it sits on', () => {
    const screen = wrap(
      <Button.Group accessibilityLabel="Actions">
        <Button>Share</Button>
      </Button.Group>,
    );
    // One lens for the group: its button is inside it and draws none of its own.
    expect(screen.getAllByTestId('native-lens')).toHaveLength(1);
    expect(props()?.restBackdrop).toBeTruthy();
  });
});

describe('a floating PageHeader', () => {
  it('draws its action group with the lens without a prop, and the bar presentation does not', () => {
    const actions = (
      <Button.Group accessibilityLabel="Header actions">
        <Button>Share</Button>
      </Button.Group>
    );
    // Floating: the window draws the group's lens over what moves behind it.
    const floating = wrap(<PageHeader title="Inbox" actions={actions} />);
    expect(floating.getAllByTestId('native-lens').length).toBeGreaterThan(0);
    expect(props()?.restBackdrop).toBeUndefined();
    floating.unmount();
    // A bar: the same lens, drawn in its place against the bar.
    const bar = wrap(<PageHeader title="Inbox" presentation="bar" actions={actions} />);
    expect(bar.getAllByTestId('native-lens').length).toBeGreaterThan(0);
    expect(props()?.restBackdrop).toBeTruthy();
  });
});

describe('a Surface with the lens material', () => {
  it('is drawn by the native lens and holds its content', () => {
    const screen = wrap(
      <Surface material="lens" testID="panel">
        <Text>Panel</Text>
      </Surface>,
    );
    expect(screen.getByTestId('native-lens')).toBeTruthy();
    expect(screen.getByText('Panel')).toBeTruthy();
  });

  it('in the page, is drawn in its place, so it scrolls and clips with the content', () => {
    // A feed's compose prompt on the lens: drawn by the window, it slid over the header and the
    // status bar as the feed scrolled (Mention's Home, Pixel 8a).
    const screen = wrap(
      <Surface material="lens">
        <Text>Prompt</Text>
      </Surface>,
    );
    expect(props()?.restBackdrop).toBeTruthy();
    screen.unmount();
    // In a floating region the window draws it, over what moves behind.
    const floating = wrap(
      <LensMaterialProvider value="lens">
        <Surface material="lens">
          <Text>Bar</Text>
        </Surface>
      </LensMaterialProvider>,
    );
    expect(props()?.restBackdrop).toBeUndefined();
    floating.unmount();
  });

  it('draws no emulated edge on the lens: a paint inside it keeps its fill, a lens button its shade off', () => {
    // A selection painted on the glass (a bar's highlight): its fill only, no rim or sheen.
    const screen = wrap(
      <Surface material="lens">
        <SurfacePaint fill="#ff0000" testID="selection" />
      </Surface>,
    );
    const selection = StyleSheet.flatten(screen.getByTestId('selection').props.style);
    expect(selection.backgroundColor).toBe('#ff0000');
    expect(selection.boxShadow).toBeUndefined();
    screen.unmount();
    // Off the lens the paint keeps the fill without adding a simulated shadow.
    const off = wrap(<SurfacePaint fill="#ff0000" testID="selection" />);
    const offStyle = StyleSheet.flatten(off.getByTestId('selection').props.style);
    expect(offStyle.backgroundColor).toBe('#ff0000');
    expect(offStyle.boxShadow).toBeUndefined();
    off.unmount();
    // A lens button: the engine draws its shadow, the button none of its own.
    const alone = wrap(
      <Button material="lens" testID="share">
        Share
      </Button>,
    );
    const pressable = alone.getByTestId('share').props.style;
    const box = StyleSheet.flatten(
      typeof pressable === 'function' ? pressable({ pressed: false, hovered: false }) : pressable,
    );
    expect(box.boxShadow).toBeUndefined();
    alone.unmount();
    // Every button with a material is the lens: one in the page is drawn in its place, with no shade
    // and no paint of its own.
    const plain = wrap(<Button testID="share">Share</Button>);
    expect(plain.getByTestId('native-lens')).toBeTruthy();
    expect(props()?.restBackdrop).toBeTruthy();
    expect(plain.UNSAFE_queryAllByType(SurfacePaint)).toHaveLength(0);
    const own = plain.getByTestId('share').props.style;
    expect(
      StyleSheet.flatten(typeof own === 'function' ? own({ pressed: false, hovered: false }) : own)
        .boxShadow,
    ).toBeUndefined();
  });

  it('keeps the shared paint without the prop', () => {
    const screen = wrap(
      <Surface>
        <Text>Panel</Text>
      </Surface>,
    );
    expect(screen.queryByTestId('native-lens')).toBeNull();
  });

  it('keeps the shared paint in a separate window, where there is nothing behind to refract', () => {
    const screen = wrap(
      <BlurWindow>
        <Surface material="lens">
          <Text>Dialog</Text>
        </Surface>
      </BlurWindow>,
    );
    expect(screen.queryByTestId('native-lens')).toBeNull();
    expect(screen.getByText('Dialog')).toBeTruthy();
  });

  it('keeps the shared paint in the ComposerPopover window', () => {
    const anchorRef = {
      current: {
        measureInWindow: (cb: (x: number, y: number, w: number, h: number) => void) =>
          cb(100, 400, 80, 32),
      },
    };
    const screen = wrap(
      <ComposerPopover
        open
        onOpenChange={() => {}}
        anchorRef={anchorRef}
        label="Effort"
        side="bottom"
        sideOffset={8}
      >
        <Surface material="lens">
          <Text>Effort</Text>
        </Surface>
      </ComposerPopover>,
    );
    expect(screen.queryByTestId('native-lens')).toBeNull();
    expect(screen.getByText('Effort')).toBeTruthy();
  });
});

describe('a bottom toolbar composed of islands', () => {
  it('draws a circle, a central pill and a circle with the lens', () => {
    const screen = wrap(
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <BlurIsland>
          <Button
            iconOnly
            material="shared"
            appearance="plain"
            icon={RiFilterLine}
            accessibilityLabel="Filter"
          />
        </BlurIsland>
        <BlurIsland>
          <Button material="shared" appearance="plain">
            Inbox
          </Button>
        </BlurIsland>
        <BlurIsland>
          <Button
            iconOnly
            material="shared"
            appearance="plain"
            icon={RiSearchLine}
            accessibilityLabel="Search"
          />
        </BlurIsland>
      </View>,
    );
    expect(screen.getAllByTestId('native-lens')).toHaveLength(3);
    expect(screen.getByLabelText('Filter')).toBeTruthy();
    expect(screen.getByText('Inbox')).toBeTruthy();
  });

  it('floats: the window draws an island over what moves behind, in the page too', () => {
    wrap(
      <BlurIsland>
        <Text>Map layers</Text>
      </BlurIsland>,
    );
    expect(props()?.restBackdrop).toBeUndefined();
  });

  it('paints its own material without the lens material', () => {
    const screen = wrap(
      <BlurIsland material="surface" testID="island">
        <Text>Layers</Text>
      </BlurIsland>,
    );
    expect(screen.queryByTestId('native-lens')).toBeNull();
    expect(screen.getByTestId('island-material')).toBeTruthy();
  });
});

describe('the tab bar on the lens', () => {
  it('is one lens behind its items, drawn by the window, with no paint of its own', () => {
    const screen = wrap(
      <TabBar activeIndex={0} blur={false}>
        <TabBarButton item={{ name: 'home', label: 'Home', icon: <Text>h</Text> }} index={0} />
        <TabBarButton item={{ name: 'search', label: 'Search', icon: <Text>s</Text> }} index={1} />
      </TabBar>,
    );
    expect(screen.getAllByTestId('native-lens')).toHaveLength(1);
    expect(props()?.restBackdrop).toBeUndefined();
    expect(screen.getByLabelText('Search')).toBeTruthy();
  });
});
