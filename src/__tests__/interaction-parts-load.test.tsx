import type React from 'react';
import { act, render } from '@testing-library/react-native';

import { DatePicker } from '../date-picker';
import { datePickerParts } from '../date-picker/load-picker-parts';
import { lazyPart } from '../hooks/use-lazy-part';
import { BloomThemeProvider } from '../theme/BloomThemeProvider';
import { toast, ToastOutlet } from '../toast';
import { toasterOverlay } from '../toast/load-toaster-overlay';
import { toastStore } from '../toast/toast-store';

// The toast host portals through react-dom on the web file jest resolves.
jest.mock('../portal/index.web', () => ({
  Portal: ({ children }: { children: React.ReactNode }) => children,
}));

const themed = (node: React.ReactNode) => (
  <BloomThemeProvider mode="light" colorPreset="teal">
    {node}
  </BloomThemeProvider>
);

/** Lets the dynamic import and the re-render it schedules settle. */
const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });

afterEach(() => {
  act(() => toastStore.dismissToast(undefined));
});

// Each test file has its own module registry, so nothing here is loaded yet.
test('the toast overlay loads with the first toast, then the toast shows', async () => {
  const { queryByText } = render(themed(<ToastOutlet />));
  expect(toasterOverlay.current()).toBeUndefined();

  act(() => {
    toast('Saved');
  });
  await settle();

  expect(toasterOverlay.current()).toBeDefined();
  expect(queryByText('Saved')).not.toBeNull();
});

test('a date picker opens once its panel has loaded, never as an empty popup', async () => {
  expect(datePickerParts.current()).toBeUndefined();
  const { queryByTestId } = render(
    themed(<DatePicker defaultValue={new Date(2026, 8, 16)} defaultOpen testID="dp" />),
  );
  // Requested open, panel not loaded: the trigger shows and the popup waits.
  expect(queryByTestId('dp-calendar-month-0-day-20')).toBeNull();
  await settle();
  expect(queryByTestId('dp-calendar-month-0-day-20')).not.toBeNull();
});

test('a failed load can be retried', async () => {
  let attempts = 0;
  const part = lazyPart(async () => {
    attempts += 1;
    if (attempts === 1) throw new Error('chunk failed');
    return 'loaded';
  });
  await expect(part.load()).rejects.toThrow('chunk failed');
  expect(part.current()).toBeUndefined();
  await expect(part.load()).resolves.toBe('loaded');
  expect(part.current()).toBe('loaded');
});
