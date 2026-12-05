/**
 * @jest-environment jsdom
 */

/**
 * `Dialog` on WEB, from the keyboard: focus in on open, Tab kept inside,
 * focus back on close, and Escape — including from the dialog's own text
 * field, which is where a command palette keeps its focus.
 *
 * What shipped: the dialog listened for Escape on `document`, and
 * react-native-web's `TextInput` stops the propagation of every keydown it
 * gets, so with the caret in the palette's search box Escape did nothing. Focus
 * stayed on the page behind when it opened and was dropped on `<body>` when it
 * closed.
 *
 * Keys are dispatched on `document.activeElement`, never on an element picked
 * by the test, so a focus move that did not happen fails the next assertion.
 */
import React from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';

jest.mock('react-native', () => jest.requireActual('react-native-web'));
// Jest resolves no platform forks: the bare `../bottom-sheet` the bottom
// placement imports would be the NATIVE shell (an RN `Modal`). Use the one a
// web bundle gets.
jest.mock('../bottom-sheet', () => jest.requireActual('../bottom-sheet/index.web'));

import { Pressable, Text, TextInput } from 'react-native';

import { BloomThemeProvider } from '../theme/BloomThemeProvider';
import { Dialog } from '../dialog/Dialog.web';
import { useDialogControl } from '../dialog/context';
import { createSurfaceHost } from '../surfaces/SurfaceHost';
import { present, getSnapshot, resetSurfaces } from '../surfaces/surface-store';
import { BottomSheet } from '../bottom-sheet/BottomSheet.web';
import { resetOverlayStack } from '../overlay/stack';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;
let opener: HTMLButtonElement;

beforeEach(() => {
  jest.useFakeTimers();
  resetOverlayStack();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  opener = document.createElement('button');
  opener.textContent = 'Open';
  document.body.appendChild(opener);
  opener.focus();
});

afterEach(() => {
  act(() => root.unmount());
  resetSurfaces();
  container.remove();
  opener.remove();
  resetOverlayStack();
  jest.useRealTimers();
});

function mount(ui: React.ReactElement) {
  act(() => {
    root.render(
      <BloomThemeProvider mode="light" colorPreset="teal">
        {ui}
      </BloomThemeProvider>,
    );
  });
  // The initial-focus frame, and anything the content scheduled.
  act(() => jest.runOnlyPendingTimers());
}

function press(key: string, init: KeyboardEventInit = {}) {
  const target = document.activeElement ?? document.body;
  let event!: KeyboardEvent;
  act(() => {
    event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
    target.dispatchEvent(event);
  });
  // The deferred Escape check runs after dispatch.
  act(() => jest.runOnlyPendingTimers());
  return event;
}

/** A dialog panel by its name (the reanimated mock drops `data-testid`). */
function dialogNamed(name: string): HTMLElement {
  const node = document.querySelector<HTMLElement>(`[role="dialog"][aria-label="${name}"]`);
  if (!node) throw new Error(`no ${name} dialog`);
  return node;
}

function byTestId(id: string): HTMLElement {
  const node = document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  if (!node) throw new Error(`no ${id}`);
  return node;
}

function Controlled({
  onClose,
  dismissOnBackdrop,
  children,
}: {
  onClose?: () => void;
  dismissOnBackdrop?: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = React.useState(true);
  return (
    <Dialog
      open={open}
      onClose={() => {
        onClose?.();
        setOpen(false);
      }}
      dismissOnBackdrop={dismissOnBackdrop}
      placement="center"
      label="Palette"
      testID="dialog"
    >
      {children}
    </Dialog>
  );
}

const Search = () => <TextInput testID="search" accessibilityLabel="Search" />;
const Row = ({ id }: { id: string }) => (
  <Pressable
    testID={id}
    accessibilityRole="button"
    accessibilityLabel={id}
    onPress={() => undefined}
  >
    <Text>{id}</Text>
  </Pressable>
);

describe('Dialog.web keyboard and focus', () => {
  it('moves focus to the next dialog opened from the close callback', () => {
    function Handoff() {
      const first = useDialogControl();
      const second = useDialogControl();
      React.useEffect(() => first.open(), [first]);
      return (
        <>
          <Dialog control={first} placement="center" label="First dialog">
            <Pressable
              testID="next-dialog"
              accessibilityRole="button"
              onPress={() => first.close(() => second.open())}
            >
              <Text>Next</Text>
            </Pressable>
          </Dialog>
          <Dialog control={second} placement="center" label="Second dialog">
            <TextInput testID="second-input" accessibilityLabel="Second input" />
          </Dialog>
        </>
      );
    }

    mount(<Handoff />);
    expect(dialogNamed('First dialog').contains(document.activeElement)).toBe(true);
    act(() => byTestId('next-dialog').click());
    act(() => jest.runOnlyPendingTimers());
    act(() => jest.runOnlyPendingTimers());
    expect(dialogNamed('Second dialog').contains(document.activeElement)).toBe(true);
  });

  it('moves focus into the dialog on open', () => {
    mount(
      <Controlled>
        <Row id="first" />
        <Row id="second" />
      </Controlled>,
    );
    expect(dialogNamed('Palette').contains(document.activeElement)).toBe(true);
    expect(document.activeElement).toBe(byTestId('first'));
  });

  it('keeps focus the content gave itself on mount', () => {
    mount(
      <Controlled>
        <Row id="first" />
        <TextInput testID="search" accessibilityLabel="Search" autoFocus />
      </Controlled>,
    );
    expect(document.activeElement).toBe(byTestId('search'));
  });

  it('closes on Escape from inside its own text field', () => {
    const onClose = jest.fn();
    mount(
      <Controlled onClose={onClose}>
        <Search />
      </Controlled>,
    );
    expect(document.activeElement).toBe(byTestId('search'));
    press('Escape');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('returns focus to the element that opened it', () => {
    mount(
      <Controlled>
        <Search />
      </Controlled>,
    );
    press('Escape');
    act(() => jest.runAllTimers());
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(document.activeElement).toBe(opener);
  });

  it('wraps Tab and Shift+Tab at its edges', () => {
    mount(
      <Controlled>
        <Search />
        <Row id="last" />
      </Controlled>,
    );
    expect(document.activeElement).toBe(byTestId('search'));
    const back = press('Tab', { shiftKey: true });
    expect(back.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(byTestId('last'));
    const forward = press('Tab');
    expect(forward.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(byTestId('search'));
  });

  it('leaves Escape to a control that keeps it', () => {
    const onClose = jest.fn();
    mount(
      <Controlled onClose={onClose}>
        <TextInput
          testID="search"
          accessibilityLabel="Search"
          onKeyPress={(event) => {
            if (event.nativeEvent.key === 'Escape') event.preventDefault();
          }}
        />
      </Controlled>,
    );
    press('Escape');
    expect(onClose).not.toHaveBeenCalled();
  });

  it('ignores Escape when it may not be dismissed', () => {
    const onClose = jest.fn();
    mount(
      <Controlled onClose={onClose} dismissOnBackdrop={false}>
        <Search />
      </Controlled>,
    );
    press('Escape');
    expect(onClose).not.toHaveBeenCalled();
  });

  it('closes one layer per Escape: the dialog opened last first', () => {
    const outerClose = jest.fn();
    const innerClose = jest.fn();
    function Nested() {
      const [inner, setInner] = React.useState(false);
      return (
        <Controlled onClose={outerClose}>
          <Pressable
            testID="open-inner"
            accessibilityRole="button"
            accessibilityLabel="Shortcuts"
            onPress={() => setInner(true)}
          >
            <Text>Shortcuts</Text>
          </Pressable>
          <Dialog
            open={inner}
            onClose={() => {
              innerClose();
              setInner(false);
            }}
            placement="center"
            label="Shortcuts"
            testID="inner"
          >
            <Search />
          </Dialog>
        </Controlled>
      );
    }
    mount(<Nested />);
    const trigger = byTestId('open-inner');
    expect(document.activeElement).toBe(trigger);
    act(() => trigger.click());
    act(() => jest.runOnlyPendingTimers());
    expect(dialogNamed('Shortcuts').contains(document.activeElement)).toBe(true);
    press('Escape');
    expect(innerClose).toHaveBeenCalledTimes(1);
    expect(outerClose).not.toHaveBeenCalled();
    act(() => jest.runAllTimers());
    // Focus went back to the control in the outer dialog that opened it.
    expect(document.activeElement).toBe(trigger);
    press('Escape');
    expect(outerClose).toHaveBeenCalledTimes(1);
  });

  describe('the bottom placement (the shared BottomSheet)', () => {
    function Sheet({
      onClose,
      dismissOnBackdrop,
    }: {
      onClose: () => void;
      dismissOnBackdrop?: boolean;
    }) {
      const [open, setOpen] = React.useState(true);
      return (
        <Dialog
          open={open}
          onClose={() => {
            onClose();
            setOpen(false);
          }}
          dismissOnBackdrop={dismissOnBackdrop}
          placement="bottom"
          label="Shortcuts"
        >
          <Search />
        </Dialog>
      );
    }

    it('moves focus in, and closes on Escape from its text field', () => {
      const onClose = jest.fn();
      mount(<Sheet onClose={onClose} />);
      const search = byTestId('search');
      expect(document.activeElement).toBe(search);
      press('Escape');
      // The sheet reports the close once its exit has run.
      act(() => jest.runAllTimers());
      expect(onClose).toHaveBeenCalledTimes(1);
      expect(document.activeElement).toBe(opener);
    });

    it('keeps a sheet that may not be dismissed', () => {
      const onClose = jest.fn();
      mount(<Sheet onClose={onClose} dismissOnBackdrop={false} />);
      press('Escape');
      act(() => jest.runAllTimers());
      expect(onClose).not.toHaveBeenCalled();
    });
  });
});

describe('bottom dialog panel semantics', () => {
  it('names and describes the modal panel from its declarative content', () => {
    mount(
      <Dialog
        open
        placement="bottom"
        title="Account preferences"
        description="Manage your account."
      >
        <TextInput accessibilityLabel="Display name" />
      </Dialog>,
    );
    const dialogs = document.querySelectorAll<HTMLElement>('[role="dialog"]');
    expect(dialogs).toHaveLength(1);
    const panel = dialogs[0]!;
    expect(panel.getAttribute('aria-modal')).toBe('true');
    expect(document.getElementById(panel.getAttribute('aria-labelledby')!)?.textContent).toBe(
      'Account preferences',
    );
    expect(document.getElementById(panel.getAttribute('aria-describedby')!)?.textContent).toBe(
      'Manage your account.',
    );
    expect(panel.querySelector('[aria-label="Display name"]')).not.toBeNull();
    expect(panel.tabIndex).toBe(-1);
  });

  it('includes navigation top toolbar controls within the named dialog', () => {
    mount(
      <Dialog
        open
        placement="bottom"
        title="Unused title"
        description="Unused description"
        header={{ title: 'Account preferences' }}
      >
        <Pressable accessibilityRole="button">
          <Text>Save</Text>
        </Pressable>
      </Dialog>,
    );
    const panel = dialogNamed('Account preferences');
    expect(panel.getAttribute('aria-modal')).toBe('true');
    expect(panel.querySelectorAll('button').length).toBeGreaterThanOrEqual(2);
    expect(panel.hasAttribute('aria-labelledby')).toBe(false);
    expect(panel.hasAttribute('aria-describedby')).toBe(false);
    expect(document.querySelectorAll('[role="dialog"]')).toHaveLength(1);
  });

  it('uses an explicit label for custom content without dangling text associations', () => {
    mount(
      <Dialog open placement="bottom" label="Sign in">
        <TextInput accessibilityLabel="Email" />
      </Dialog>,
    );
    const panel = dialogNamed('Sign in');
    expect(panel.hasAttribute('aria-labelledby')).toBe(false);
    expect(panel.hasAttribute('aria-describedby')).toBe(false);
    expect(panel.querySelector('[aria-label="Email"]')).not.toBeNull();
  });
});

describe('temporarily unavailable modal controls', () => {
  it('keeps Tab on the topmost empty panel without activating the parent trap', () => {
    function NestedPending() {
      const [inner, setInner] = React.useState(false);
      return (
        <Dialog open label="Outer">
          <Pressable
            testID="open-pending"
            accessibilityRole="button"
            onPress={() => setInner(true)}
          >
            <Text>Open pending</Text>
          </Pressable>
          <Dialog open={inner} label="Inner pending" dismissOnBackdrop={false}>
            <button disabled>Unavailable</button>
          </Dialog>
        </Dialog>
      );
    }
    mount(<NestedPending />);
    act(() => byTestId('open-pending').click());
    act(() => jest.runOnlyPendingTimers());
    const panel = dialogNamed('Inner pending');
    expect(document.activeElement).toBe(panel);
    for (const shiftKey of [false, true, false]) {
      expect(press('Tab', { shiftKey }).defaultPrevented).toBe(true);
      expect(document.activeElement).toBe(panel);
    }
    press('Escape');
    expect(document.activeElement).toBe(panel);
  });
});

describe('closing before the entry focus frame', () => {
  it('does not steal restored focus into a child that is already exiting', () => {
    function CloseImmediately({ close }: { close: () => void }) {
      React.useLayoutEffect(close, [close]);
      return <button>Transient child action</button>;
    }
    function Nested() {
      const [child, setChild] = React.useState(false);
      const closeChild = React.useCallback(() => setChild(false), []);
      return (
        <Dialog open label="Parent">
          <Pressable
            testID="rapid-child-opener"
            accessibilityRole="button"
            onPress={() => setChild(true)}
          >
            <Text>Open child</Text>
          </Pressable>
          <Dialog open={child} label="Transient child" placement="end">
            <CloseImmediately close={closeChild} />
          </Dialog>
        </Dialog>
      );
    }
    mount(<Nested />);
    const trigger = byTestId('rapid-child-opener');
    expect(document.activeElement).toBe(trigger);
    act(() => trigger.click());
    expect(document.activeElement).toBe(trigger);
    // An exiting child must not trap Tab back into itself after returning focus.
    const tab = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    act(() => trigger.dispatchEvent(tab));
    expect(tab.defaultPrevented).toBe(false);
    expect(document.activeElement).toBe(trigger);
    // Closing has already restored the opener, but the entry RAF is pending.
    act(() => jest.advanceTimersByTime(20));
    expect(document.activeElement).toBe(trigger);
    act(() => jest.runAllTimers());
    expect(document.querySelector('[aria-label="Transient child"]')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });
});

it('preserves the opener when Escape dismisses a nested child before its autofocus frame', () => {
  function Nested() {
    const [child, setChild] = React.useState(false);
    return (
      <Dialog open label="Parent">
        <Pressable
          testID="escape-child-opener"
          accessibilityRole="button"
          onPress={() => setChild(true)}
        >
          <Text>Open child</Text>
        </Pressable>
        <Dialog
          open={child}
          onClose={() => setChild(false)}
          label="Transient child"
          placement="end"
        >
          <button>Transient child action</button>
        </Dialog>
      </Dialog>
    );
  }
  mount(<Nested />);
  const trigger = byTestId('escape-child-opener');
  act(() => trigger.click());
  expect(document.activeElement).toBe(trigger);
  // No animation frame has run between the pointer opening and Escape.
  press('Escape');
  act(() => jest.runAllTimers());
  expect(document.querySelector('[aria-label="Transient child"]')).toBeNull();
  expect(document.activeElement).toBe(trigger);
});

it('Escape closes only a standalone sheet above a managed dialog, then the dialog', () => {
  const { SurfaceHost } = createSurfaceHost(Dialog);
  const onSheetDismiss = jest.fn();
  function Help() {
    const [open, setOpen] = React.useState(false);
    return (
      <>
        <Pressable testID="open-alia" onPress={() => setOpen(true)}>
          <Text>Ask Alia</Text>
        </Pressable>
        {open ? (
          <BottomSheet
            open={open}
            accessibilityLabel="Alia"
            onDismiss={() => {
              setOpen(false);
              onSheetDismiss();
            }}
          >
            <Text>How can I help?</Text>
          </BottomSheet>
        ) : null}
      </>
    );
  }
  mount(<SurfaceHost />);
  act(() => {
    void present(() => <Help />, { placement: 'center', label: 'Help' });
  });
  act(() => jest.runOnlyPendingTimers());
  act(() => byTestId('open-alia').click());
  act(() => jest.runOnlyPendingTimers());
  expect(dialogNamed('Alia')).toBeTruthy();
  press('Escape');
  act(() => jest.runOnlyPendingTimers());
  expect(onSheetDismiss).toHaveBeenCalledTimes(1);
  expect(getSnapshot()).toHaveLength(1);
  expect(getSnapshot()[0]?.status).toBe('open');
  expect(dialogNamed('Help')).toBeTruthy();
  press('Escape');
  act(() => jest.runOnlyPendingTimers());
  expect(getSnapshot()).toHaveLength(0);
});

it('renders detached bottom placement on the same web modal surface', () => {
  mount(
    <Dialog
      open
      placement="bottom"
      detached
      label="Detached payment"
      panelStyle={{ maxWidth: 540 }}
    >
      <TextInput testID="detached-input" placeholder="Payment reference" />
    </Dialog>,
  );
  const panel = dialogNamed('Detached payment');
  expect(panel.getAttribute('aria-modal')).toBe('true');
  expect(panel.tabIndex).toBe(-1);
  expect(panel.contains(byTestId('detached-input'))).toBe(true);
  expect(document.querySelector('[data-testid="dialog-sheet-safe-area"]')).toBeNull();
});

it.each(['bottom', 'center', 'left'] as const)(
  'includes a fixed bottom toolbar inside the %s modal keyboard boundary',
  (placement) => {
    mount(
      <Dialog
        open
        placement={placement}
        label="Footer dialog"
        footer={<TextInput testID="footer-control" />}
      >
        <Text>Body</Text>
      </Dialog>,
    );
    expect(dialogNamed('Footer dialog').contains(byTestId('footer-control'))).toBe(true);
  },
);
