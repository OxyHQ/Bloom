import { EventEmitter } from 'node:events';
import { useLayoutEffect } from 'react';
import { render } from '@testing-library/react-native';
import type { TextInputInstance } from 'react-native';
import { useKeyboardImage } from '../chat-composer/keyboard-content/use-keyboard-image.native';
import type { KeyboardImageProps } from '../chat-composer/keyboard-content/types';

const mockBridge = { bind: jest.fn(), unbind: jest.fn() };
const mockEvents = new EventEmitter();

jest.mock('react-native', () => ({
  ...jest.requireActual('react-native'),
  NativeModules: {
    get BloomKeyboardContentV1() {
      return mockBridge;
    },
  },
  DeviceEventEmitter: {
    addListener(name: string, handler: () => void) {
      mockEvents.on(name, handler);
      return {
        remove() {
          mockEvents.off(name, handler);
        },
      };
    },
  },
}));

const focusedEditor = {} as TextInputInstance;
const image = { uri: 'file:///cache/test.png', name: 'image.png', mimeType: 'image/png', size: 74 };

function Editor({
  keyboardImageScope,
  onKeyboardImage,
  onKeyboardImageError,
  eventCount = 0,
}: KeyboardImageProps & { eventCount?: number }) {
  const setRef = useKeyboardImage(onKeyboardImage, onKeyboardImageError, keyboardImageScope);
  useLayoutEffect(() => {
    setRef(focusedEditor);
    return () => setRef(null);
  }, [setRef, eventCount]);
  return null;
}

afterEach(() => jest.clearAllMocks());

it('only subscribes when the editor accepts an image', () => {
  const view = render(<Editor onKeyboardImageError={jest.fn()} />);
  expect(mockBridge.bind).not.toHaveBeenCalled();
  view.unmount();
  expect(mockBridge.unbind).not.toHaveBeenCalled();
});

it('rejects stale successes and errors when the focused field moves between drafts', () => {
  const first = jest.fn(),
    second = jest.fn(),
    latest = jest.fn(),
    error = jest.fn();
  const view = render(<Editor keyboardImageScope="one" onKeyboardImage={first} />);
  const id = mockBridge.bind.mock.calls[0]?.[1];
  expect(id).toEqual(expect.any(Number));
  mockEvents.emit('bloomKeyboardImage', { receiverId: id, image });
  expect(first).toHaveBeenCalledWith(image);
  view.rerender(
    <Editor keyboardImageScope="two" onKeyboardImage={second} onKeyboardImageError={error} />,
  );
  const nextId = mockBridge.bind.mock.calls[1]?.[1];
  expect(nextId).toEqual(expect.any(Number));
  expect(nextId).not.toBe(id);
  expect(mockBridge.unbind).toHaveBeenCalledWith(id);
  mockEvents.emit('bloomKeyboardImage', { receiverId: id, image });
  mockEvents.emit('bloomKeyboardImageError', { receiverId: id, reason: 'unreadable' });
  expect(second).not.toHaveBeenCalled();
  expect(error).not.toHaveBeenCalled();

  view.rerender(
    <Editor keyboardImageScope="two" onKeyboardImage={latest} onKeyboardImageError={error} />,
  );
  expect(mockBridge.bind).toHaveBeenCalledTimes(2);
  mockEvents.emit('bloomKeyboardImage', { receiverId: nextId, image });
  mockEvents.emit('bloomKeyboardImageError', { receiverId: nextId, reason: 'too-large' });
  expect(latest).toHaveBeenCalledWith(image);
  expect(error).toHaveBeenCalledWith('too-large');
  view.unmount();
  expect(mockBridge.unbind).toHaveBeenLastCalledWith(nextId);
  expect(mockEvents.listenerCount('bloomKeyboardImage')).toBe(0);
  expect(mockEvents.listenerCount('bloomKeyboardImageError')).toBe(0);
});

it('keeps the same receiver across native edit events that reattach the host ref', () => {
  const onImage = jest.fn();
  const view = render(<Editor onKeyboardImage={onImage} />);
  const id = mockBridge.bind.mock.calls[0][1];
  for (let eventCount = 1; eventCount <= 5; eventCount++) {
    view.rerender(<Editor onKeyboardImage={onImage} eventCount={eventCount} />);
  }
  expect(mockBridge.bind).toHaveBeenCalledTimes(1);
  expect(mockBridge.unbind).not.toHaveBeenCalled();
  mockEvents.emit('bloomKeyboardImage', { receiverId: id, image });
  expect(onImage).toHaveBeenCalledWith(image);
  view.unmount();
  expect(mockBridge.unbind).toHaveBeenCalledTimes(1);
});
