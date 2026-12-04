import { useCallback, useLayoutEffect, useRef } from 'react';
import {
  DeviceEventEmitter,
  findNodeHandle,
  NativeModules,
  type TextInputInstance,
} from 'react-native';
import type { ComposerKeyboardImage, KeyboardImageError, KeyboardImageProps } from './types';

interface KeyboardReceiver {
  bind(editorTag: number, receiverId: number): void;
  unbind(receiverId: number): void;
}

let nextReceiverId = 0;

export function useKeyboardImage(
  onImage: KeyboardImageProps['onKeyboardImage'],
  onError: KeyboardImageProps['onKeyboardImageError'],
  scope?: string,
) {
  const callback = useRef(onImage);
  const errorCallback = useRef(onError);
  useLayoutEffect(() => {
    callback.current = onImage;
    errorCallback.current = onError;
  }, [onImage, onError]);
  const cleanup = useRef<(() => void) | undefined>(undefined);
  const enabled = Boolean(onImage);
  return useCallback(
    (editor: TextInputInstance | null) => {
      cleanup.current?.();
      cleanup.current = undefined;
      if (!editor || !enabled) return;
      const bridge: KeyboardReceiver | undefined = NativeModules.BloomKeyboardContentV1;
      if (!bridge) return;
      const tag = findNodeHandle(editor);
      if (tag == null) return;
      const id = ++nextReceiverId;
      const listener = DeviceEventEmitter.addListener(
        'bloomKeyboardImage',
        (event: { receiverId: number; image: ComposerKeyboardImage }) => {
          if (event.receiverId === id) void callback.current?.(event.image);
        },
      );
      const errors = DeviceEventEmitter.addListener(
        'bloomKeyboardImageError',
        (event: { receiverId: number; reason: KeyboardImageError }) => {
          if (event.receiverId === id) errorCallback.current?.(event.reason);
        },
      );
      cleanup.current = () => {
        listener.remove();
        errors.remove();
        bridge.unbind(id);
      };
      bridge.bind(tag, id);
    },
    // A new draft needs a new receiver even while the same native editor keeps focus.
    [enabled, scope],
  );
}
