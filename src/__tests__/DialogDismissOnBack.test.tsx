/**
 * `dismissOnBack`: Android Back closes a dialog that a tap outside or a drag must not close.
 *
 * What shipped: `dismissOnBackdrop={false}` also refused Android Back, so Oxy's sign-in sheet
 * (presented with it, so a stray tap cannot lose a half-typed code) closed only from its X on a
 * Pixel 8a. Back is the system's back, which Android's own dialogs keep apart from the scrim
 * (`setCancelable` vs `setCanceledOnTouchOutside`).
 *
 * `dismissOnBack` defaults to `dismissOnBackdrop`, so a dialog that does not set it behaves as
 * before; when the header shows a back button, Back takes it first (a step back inside the
 * dialog), whatever either prop says.
 */
import React from 'react';
import { Modal, Text } from 'react-native';
import { act, render } from '@testing-library/react-native';

import { Dialog, useDialogControl } from '../dialog';
import { resolveDismissAttempt } from '../dialog/dismiss-attempt';
import { useDialogHeader } from '../dialog/DialogHeader';
import { BloomThemeProvider } from '../theme/BloomThemeProvider';
import type { DialogProps } from '../dialog/types';

beforeEach(() => jest.useFakeTimers());
afterEach(() => {
  jest.runOnlyPendingTimers();
  jest.useRealTimers();
});

function Sheet({
  props,
  children,
  onReady,
}: {
  props: Partial<DialogProps>;
  children?: React.ReactNode;
  onReady: (control: ReturnType<typeof useDialogControl>) => void;
}) {
  const control = useDialogControl();
  onReady(control);
  return (
    <Dialog control={control} placement="bottom" {...props}>
      {children ?? <Text>Body</Text>}
    </Dialog>
  );
}

function openSheet(props: Partial<DialogProps>, children?: React.ReactNode) {
  const onClose = jest.fn();
  let control: ReturnType<typeof useDialogControl> | undefined;
  const screen = render(
    <BloomThemeProvider mode="light" colorPreset="teal">
      <Sheet
        props={{ ...props, onClose }}
        onReady={(c) => {
          control = c;
        }}
      >
        {children}
      </Sheet>
    </BloomThemeProvider>,
  );
  act(() => control?.open());
  const back = () => {
    act(() => screen.UNSAFE_getByType(Modal).props.onRequestClose());
    act(() => jest.advanceTimersByTime(400));
  };
  return { screen, onClose, back };
}

describe('Dialog dismissOnBack (native bottom sheet, Android Back)', () => {
  it('defaults to dismissOnBackdrop: a protected dialog still refuses Back', () => {
    const { screen, onClose, back } = openSheet({ dismissOnBackdrop: false });
    back();
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByText('Body')).toBeTruthy();
  });

  it('defaults to dismissOnBackdrop: an ordinary dialog closes on Back', () => {
    const { onClose, back } = openSheet({});
    back();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('closes on Back when dismissOnBack allows it, while the backdrop still may not', () => {
    const { onClose, back } = openSheet({ dismissOnBackdrop: false, dismissOnBack: true });
    back();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('keeps it open on Back when dismissOnBack refuses it, even if the backdrop may close it', () => {
    const { onClose, back } = openSheet({ dismissOnBack: false });
    back();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("takes the header's back first when a screen shows one, and closes only once it has none", () => {
    const stepBack = jest.fn();
    function Step({ inner }: { inner: boolean }) {
      useDialogHeader({ title: 'Sign in', onBack: inner ? stepBack : undefined });
      return <Text>{inner ? 'Password' : 'Email'}</Text>;
    }
    function Steps() {
      const [inner, setInner] = React.useState(true);
      stepBack.mockImplementation(() => setInner(false));
      return <Step inner={inner} />;
    }
    const { screen, onClose, back } = openSheet(
      { dismissOnBackdrop: false, dismissOnBack: true, header: { title: 'Sign in' } },
      <Steps />,
    );
    expect(screen.getByText('Password')).toBeTruthy();
    back();
    expect(stepBack).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByText('Email')).toBeTruthy();
    back();
    expect(stepBack).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe('resolveDismissAttempt', () => {
  it('lets the backdrop and a drag follow dismissOnBackdrop only', () => {
    const headerBack = jest.fn();
    for (const reason of ['backdrop', 'drag'] as const) {
      expect(
        resolveDismissAttempt(reason, {
          dismissOnBackdrop: true,
          dismissOnBack: false,
          headerBack,
        }),
      ).toBe(true);
      expect(
        resolveDismissAttempt(reason, {
          dismissOnBackdrop: false,
          dismissOnBack: true,
          headerBack,
        }),
      ).toBe(false);
    }
    expect(headerBack).not.toHaveBeenCalled();
  });

  it('lets Back follow dismissOnBack when the header has no back', () => {
    expect(resolveDismissAttempt('back', { dismissOnBackdrop: false, dismissOnBack: true })).toBe(
      true,
    );
    expect(resolveDismissAttempt('back', { dismissOnBackdrop: true, dismissOnBack: false })).toBe(
      false,
    );
  });

  it("runs the header's back instead of closing", () => {
    const headerBack = jest.fn();
    expect(
      resolveDismissAttempt('back', { dismissOnBackdrop: true, dismissOnBack: true, headerBack }),
    ).toBe(false);
    expect(headerBack).toHaveBeenCalledTimes(1);
  });
});
