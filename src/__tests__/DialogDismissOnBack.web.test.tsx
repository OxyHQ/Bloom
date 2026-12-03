/**
 * @jest-environment jsdom
 */

/**
 * `dismissOnBack` on the web: Escape is the system's back. It follows `dismissOnBack` (default
 * `dismissOnBackdrop`), and takes the header's back first when the header shows one. The native
 * side (Android Back) is `DialogDismissOnBack.test.tsx`.
 */
import React from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';

jest.mock('react-native', () => jest.requireActual('react-native-web'));
jest.mock('../bottom-sheet', () => jest.requireActual('../bottom-sheet/index.web'));

import { Text, TextInput } from 'react-native';

import { BloomThemeProvider } from '../theme/BloomThemeProvider';
import { Dialog } from '../dialog/Dialog.web';
import { useDialogHeader } from '../dialog/DialogHeader';
import { resetOverlayStack } from '../overlay/stack';
import type { DialogProps } from '../dialog/types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  jest.useFakeTimers();
  resetOverlayStack();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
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
  act(() => jest.runOnlyPendingTimers());
}

function escape() {
  const target = document.activeElement ?? document.body;
  act(() => {
    target.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
    );
  });
  act(() => jest.runOnlyPendingTimers());
}

function Controlled({
  onClose,
  props,
  children,
}: {
  onClose: () => void;
  props: Partial<DialogProps>;
  children?: React.ReactNode;
}) {
  const [open, setOpen] = React.useState(true);
  return (
    <Dialog
      open={open}
      onClose={() => {
        onClose();
        setOpen(false);
      }}
      label="Sign in"
      {...props}
    >
      {children ?? <TextInput accessibilityLabel="Email" />}
    </Dialog>
  );
}

describe.each(['center', 'right'] as const)('Dialog.web dismissOnBack (%s)', (placement) => {
  it('refuses Escape on a protected dialog by default, as before', () => {
    const onClose = jest.fn();
    mount(<Controlled onClose={onClose} props={{ placement, dismissOnBackdrop: false }} />);
    escape();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('closes on Escape when dismissOnBack allows it while the backdrop may not', () => {
    const onClose = jest.fn();
    mount(
      <Controlled
        onClose={onClose}
        props={{ placement, dismissOnBackdrop: false, dismissOnBack: true }}
      />,
    );
    escape();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('keeps it open on Escape when dismissOnBack refuses it', () => {
    const onClose = jest.fn();
    mount(<Controlled onClose={onClose} props={{ placement, dismissOnBack: false }} />);
    escape();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("takes the header's back first, even on a protected dialog", () => {
    const onClose = jest.fn();
    const stepBack = jest.fn();
    function Steps() {
      const [inner, setInner] = React.useState(true);
      stepBack.mockImplementation(() => setInner(false));
      useDialogHeader({ title: 'Sign in', onBack: inner ? stepBack : undefined });
      return <Text>{inner ? 'Password' : 'Email'}</Text>;
    }
    mount(
      <Controlled
        onClose={onClose}
        props={{ placement, dismissOnBackdrop: false, header: { title: 'Sign in' } }}
      >
        <Steps />
      </Controlled>,
    );
    escape();
    expect(stepBack).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain('Email');
    // No header back now, and Back is refused (`dismissOnBack` defaults to the backdrop's false).
    escape();
    expect(stepBack).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
  });
});
