import { useLayoutEffect, useRef, useState } from 'react';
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
): (editor: TextInputInstance | null) => void {
  const callback = useRef(onImage);
  const errorCallback = useRef(onError);
  useLayoutEffect(() => {
    callback.current = onImage;
    errorCallback.current = onError;
  }, [onImage, onError]);
  // RN can detach and reattach the same host ref in a single commit as its
  // native event count advances. Bind to the mounted editor and draft.
  const [editor, setEditor] = useState<TextInputInstance | null>(null);
  const enabled = Boolean(onImage);
  useLayoutEffect(() => {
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
    bridge.bind(tag, id);
    return () => {
      listener.remove();
      errors.remove();
      bridge.unbind(id);
    };
  }, [editor, enabled, scope]);
  return setEditor;
}
