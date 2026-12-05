import { act, fireEvent, render } from '@testing-library/react-native';

import { ChatTopToolbar } from '../chat-screen/ChatTopToolbar';
import { BloomThemeProvider } from '../theme/BloomThemeProvider';
import { mockWindowSize } from './support/window-size';

let mockIsNative = false;
jest.mock('../chat-screen/shared', () => ({
  ...jest.requireActual('../chat-screen/shared'),
  get IS_NATIVE() {
    return mockIsNative;
  },
}));

describe('ChatTopToolbar measured width', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('uses the top toolbar host width and switches back after a resize on web', () => {
    mockIsNative = false;
    mockWindowSize({ width: 1440, height: 900, scale: 1, fontScale: 1 });
    const screen = render(
      <BloomThemeProvider mode="light" colorPreset="teal">
        <ChatTopToolbar title="Ana" onPressBack={() => {}} testID="top-toolbar" />
      </BloomThemeProvider>,
    );
    const topToolbar = screen.getByTestId('top-toolbar-measure');
    expect(screen.queryByTestId('top-toolbar-back')).toBeNull();

    act(() => {
      fireEvent(topToolbar, 'layout', {
        nativeEvent: { layout: { x: 0, y: 0, width: 640, height: 60 } },
      });
    });

    expect(screen.getByTestId('top-toolbar-back')).toBeTruthy();

    act(() => {
      fireEvent(topToolbar, 'layout', {
        nativeEvent: { layout: { x: 0, y: 0, width: 1280, height: 60 } },
      });
    });

    expect(screen.queryByTestId('top-toolbar-back')).toBeNull();
  });

  it('shares the identity and secondary row without losing status precedence or selection mode', () => {
    const openProfile = jest.fn();
    const props = {
      title: 'Ana',
      status: 'Online',
      typingLabel: 'Ana is typing',
      connectingLabel: 'Reconnecting',
      onPressTopToolbar: openProfile,
      titleAlign: 'center' as const,
      titleLayout: 'stacked' as const,
      titleAppearance: 'capsule' as const,
      showBack: true,
      onPressBack: jest.fn(),
      backCount: 23,
      testID: 'top-toolbar',
    };
    const screen = render(
      <BloomThemeProvider mode="light">
        <ChatTopToolbar {...props} connecting />
      </BloomThemeProvider>,
    );
    expect(screen.getByText('Reconnecting')).toBeTruthy();
    expect(screen.queryByText('Ana is typing')).toBeNull();
    expect(screen.queryByText('Online')).toBeNull();
    fireEvent.press(screen.getByTestId('top-toolbar-identity'));
    expect(openProfile).toHaveBeenCalledTimes(1);
    expect(screen.getByText('23')).toBeTruthy();
    screen.rerender(
      <BloomThemeProvider mode="light">
        <ChatTopToolbar {...props} selectionCount={2} />
      </BloomThemeProvider>,
    );
    expect(screen.queryByTestId('top-toolbar-identity')).toBeNull();
    expect(screen.queryByText('23')).toBeNull();
    expect(screen.queryByText('Ana is typing')).toBeNull();
    expect(screen.getByText('2 selected')).toBeTruthy();
  });

  it('keeps back on a wide native conversation, which has no list pane beside it', () => {
    mockIsNative = true;
    mockWindowSize({ width: 1440, height: 900, scale: 1, fontScale: 1 });
    const screen = render(
      <BloomThemeProvider mode="light" colorPreset="teal">
        <ChatTopToolbar title="Ana" onPressBack={() => {}} testID="top-toolbar" />
      </BloomThemeProvider>,
    );

    act(() => {
      fireEvent(screen.getByTestId('top-toolbar-measure'), 'layout', {
        nativeEvent: { layout: { x: 0, y: 0, width: 1280, height: 60 } },
      });
    });

    expect(screen.getByTestId('top-toolbar-back')).toBeTruthy();
  });
});
