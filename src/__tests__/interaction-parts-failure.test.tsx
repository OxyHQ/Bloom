import { act, render } from '@testing-library/react-native';
import { Text } from 'react-native';

import { BloomThemeProvider } from '../theme/BloomThemeProvider';
import { toast, ToastOutlet } from '../toast';
import { toasterOverlay } from '../toast/load-toaster-overlay';
import { toastStore } from '../toast/toast-store';

// The overlay's chunk cannot be fetched (offline, a failing CDN): its import rejects.
jest.mock('../toast/ToasterOverlay', () => {
  throw new Error('ChunkLoadError: ToasterOverlay');
});

const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });

test('a toast overlay that cannot load is reported and leaves the app running', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  const { getByText } = render(
    <BloomThemeProvider mode="light" colorPreset="teal">
      <Text>App</Text>
      <ToastOutlet />
    </BloomThemeProvider>,
  );

  act(() => {
    toast('Offline');
  });
  await settle();

  expect(getByText('App')).toBeTruthy();
  expect(toasterOverlay.current()).toBeUndefined();
  expect(warn).toHaveBeenCalledWith(
    expect.stringContaining('could not be loaded'),
    expect.any(Error),
  );
  // The failed request is not cached: a later toast tries again.
  await expect(toasterOverlay.load()).rejects.toThrow('ChunkLoadError');

  act(() => toastStore.dismissToast(undefined));
  warn.mockRestore();
});
