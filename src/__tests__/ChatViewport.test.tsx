import { Text, View } from 'react-native';
import { render } from '@testing-library/react-native';
import { createChatViewport } from '../chat-screen/ChatViewportBase';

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
