import * as ReactNative from 'react-native';
import { Text, View, Platform, type LayoutRectangle } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import * as integration from '../screen/keyboard-components';
import { ChatViewport } from '../chat-screen/ChatViewport';
import { createChatViewport } from '../chat-screen/ChatViewportBase';

jest.mock('../screen/keyboard-components', () => ({ getScreenKeyboardComponents: jest.fn() }));
jest.mock('../platform-surface/context', () => ({ usePlatformWindow: jest.fn(() => null) }));
import { usePlatformWindow } from '../platform-surface/context';

it('keeps the same composer mounted when a different pane takes the keyboard', () => {
  const keyboard = jest.fn(() => ({ KeyboardAvoidingView: View }));
  const Viewport = createChatViewport(keyboard);
  function pane(active: boolean) {
    return (
      <Viewport active={active} testID="chat" style={{ maxWidth: 780 }}>
        <Text>Draft</Text>
      </Viewport>
    );
  }
  const screen = render(pane(true));
  const draft = screen.getByText('Draft');
  expect(screen.getByTestId('chat').props).toMatchObject({
    automaticOffset: true,
    behavior: 'padding',
    enabled: true,
  });
  screen.rerender(pane(false));
  expect(screen.getByTestId('chat').props.enabled).toBe(false);
  expect(screen.getByText('Draft')).toBe(draft);
});

it('skips the native integration in desktop windows and on web', () => {
  const keyboard = jest.fn(() => ({ KeyboardAvoidingView: View }));
  jest
    .mocked(usePlatformWindow)
    .mockReturnValueOnce({} as NonNullable<ReturnType<typeof usePlatformWindow>>);
  const Desktop = createChatViewport(keyboard);
  const Web = createChatViewport(null);
  const api = render(
    <Desktop testID="desktop">
      <Text>Desktop</Text>
    </Desktop>,
  );
  expect(api.getByTestId('desktop').props.automaticOffset).toBeUndefined();
  expect(keyboard).not.toHaveBeenCalled();
  const web = render(
    <Web testID="web">
      <Text>Web</Text>
    </Web>,
  );
  expect(web.getByTestId('web').props.behavior).toBeUndefined();
});

describe('Android chat viewport window position', () => {
  const os = Platform.OS;
  const originalFrame = globalThis.requestAnimationFrame;
  const originalCancel = globalThis.cancelAnimationFrame;
  const local = { x: 0, y: 0, width: 411, height: 820 };
  const empty = { x: 0, y: 0, width: 0, height: 0 };
  const position = jest.fn<Promise<LayoutRectangle>, [number]>();
  const windowSize = { width: 411, height: 914 };

  beforeEach(() => {
    Platform.OS = 'android';
    jest.useFakeTimers();
    globalThis.requestAnimationFrame = (callback) =>
      setTimeout(() => callback(Date.now()), 16) as unknown as number;
    globalThis.cancelAnimationFrame = (handle) => clearTimeout(handle);
    jest.spyOn(ReactNative, 'findNodeHandle').mockReturnValue(72);
    jest.mocked(integration.getScreenKeyboardComponents).mockReturnValue({
      KeyboardAvoidingView: View,
      KeyboardAwareScrollView: ReactNative.ScrollView,
      KeyboardStickyView: View,
      KeyboardControllerNative: { viewPositionInWindow: position },
      useWindowDimensions: () => windowSize,
    });
  });
  afterEach(() => {
    Platform.OS = os;
    windowSize.width = 411;
    windowSize.height = 914;
    jest.useRealTimers();
    globalThis.requestAnimationFrame = originalFrame;
    globalThis.cancelAnimationFrame = originalCancel;
    jest.restoreAllMocks();
    position.mockReset();
  });

  const pane = (active = true) => (
    <ChatViewport active={active} testID="chat">
      <Text>Retained draft</Text>
    </ChatViewport>
  );

  function fixture(target = {}) {
    const screen = render(pane(), { createNodeMock: () => target });
    const chat = screen.getByTestId('chat');
    const layout = (frame = local) =>
      act(async () => {
        fireEvent(chat, 'layout', { nativeEvent: { layout: frame } });
      });
    return { screen, chat, layout };
  }

  const nextFrame = () =>
    act(async () => {
      jest.advanceTimersByTime(17);
    });

  it('rejects the cold 0×0 result and retries on the next frame without remounting', async () => {
    position.mockResolvedValueOnce(empty).mockResolvedValueOnce({ ...local, y: 46 });
    const { screen, chat, layout } = fixture();
    const draft = screen.getByText('Retained draft');
    await layout();
    expect(position).toHaveBeenCalledWith(72);
    await nextFrame();
    expect(chat.props).toMatchObject({
      automaticOffset: false,
      keyboardVerticalOffset: 46,
      enabled: true,
      behavior: 'padding',
    });
    expect(screen.getByText('Retained draft')).toBe(draft);
    await nextFrame();
    expect(position).toHaveBeenCalledTimes(2);
  });

  it('subtracts the local origin in a sheet, including a real window y of zero', async () => {
    const sheet = { ...local, y: 32, height: 480 };
    position.mockResolvedValueOnce({ ...sheet, y: 206 }).mockResolvedValueOnce({ ...sheet, y: 0 });
    const { chat, layout } = fixture();
    await layout(sheet);
    expect(chat.props.keyboardVerticalOffset).toBe(174);
    // A moving ancestor can settle after onLayout. Refresh on focus, never on
    // the progress ticks of the keyboard animation.
    await act(async () => fireEvent(chat, 'focusCapture'));
    expect(chat.props.keyboardVerticalOffset).toBe(-32);
    await nextFrame();
    expect(position).toHaveBeenCalledTimes(2);
  });

  it('ignores stale results from a rotation and a late completion from the old layout', async () => {
    const landscape = { ...local, width: 914, height: 360 };
    let finish: ((value: LayoutRectangle) => void) | undefined;
    position
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finish = resolve;
          }),
      )
      .mockResolvedValueOnce({ ...local, y: 46 })
      .mockResolvedValueOnce({ ...landscape, y: 24 });
    const { chat, layout } = fixture();
    await layout();
    await layout(landscape);
    expect(chat.props.keyboardVerticalOffset).toBe(0);
    await nextFrame();
    expect(chat.props.keyboardVerticalOffset).toBe(24);
    await act(async () => finish?.({ ...local, y: 46 }));
    expect(chat.props.keyboardVerticalOffset).toBe(24);
  });

  it('keeps a good reading through invalid results, bounds retries and refreshes on window resize', async () => {
    position
      .mockResolvedValueOnce({ ...local, y: 46 })
      .mockRejectedValueOnce(new Error('E_VIEW_NOT_FOUND'))
      .mockResolvedValue(empty);
    const { chat, layout, screen } = fixture();
    await layout();
    await layout();
    for (let n = 0; n < 5; n++) await nextFrame();
    expect(position).toHaveBeenCalledTimes(4);
    expect(chat.props.keyboardVerticalOffset).toBe(46);
    position.mockResolvedValueOnce({ ...local, y: 70 });
    windowSize.height = 960;
    await act(async () => screen.rerender(pane()));
    expect(chat.props.keyboardVerticalOffset).toBe(70);
  });

  it('cancels pending reads on deactivation and unmount, and remeasures on return', async () => {
    position
      .mockResolvedValueOnce(empty)
      .mockResolvedValueOnce({ ...local, y: 64 })
      .mockResolvedValueOnce(empty);
    const { chat, layout, screen } = fixture();
    const draft = screen.getByText('Retained draft');
    await layout();
    screen.rerender(pane(false));
    await nextFrame();
    await layout();
    expect(position).toHaveBeenCalledTimes(1);
    await act(async () => screen.rerender(pane()));
    expect(chat.props.keyboardVerticalOffset).toBe(64);
    expect(screen.getByText('Retained draft')).toBe(draft);
    await layout();
    screen.unmount();
    await nextFrame();
    expect(position).toHaveBeenCalledTimes(3);
  });

  it('uses the host measurement when a controller lacks the native position method', async () => {
    const parts = integration.getScreenKeyboardComponents();
    jest.mocked(integration.getScreenKeyboardComponents).mockReturnValue({
      ...parts,
      KeyboardControllerNative: undefined,
    });
    const { chat, layout } = fixture({
      measureInWindow: (read: (x: number, y: number, w: number, h: number) => void) =>
        read(0, 51, local.width, local.height),
    });
    await layout();
    expect(chat.props.keyboardVerticalOffset).toBe(51);
    expect(position).not.toHaveBeenCalled();
  });

  it('leaves the controller in automatic mode on iOS', () => {
    Platform.OS = 'ios';
    const { chat } = fixture();
    expect(chat.props.automaticOffset).toBe(true);
    expect(chat.props.keyboardVerticalOffset).toBeUndefined();
    expect(position).not.toHaveBeenCalled();
  });
});
