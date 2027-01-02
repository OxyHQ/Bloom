import { useCallback, useLayoutEffect, useReducer, useRef } from 'react';
import { Platform, type TextInputSelectionChangeEvent } from 'react-native';

type Range = { start: number; end: number };
type Handoff = { before: string; after: string; next: string; cleared: boolean };
type Change = (text: string) => void;

/**
 * Android can deliver the next IME edit in the same batch as the send press.
 * Until the native caret acknowledges the reset, that edit may still surround
 * the insertion with the sent draft. Only remove the old selection's exact
 * neighbours, and only after the owner has committed an empty value.
 */
function useAndroidInput(text: string, setText: Change) {
  const selection = useRef<Range>({ start: 0, end: 0 });
  const handoff = useRef<Handoff | null>(null);
  const queued = useRef<string | null>(null);
  const [, commit] = useReducer((n: number) => n + 1, 0);

  const onSubmit = useCallback((value: string) => {
    const { start, end } = selection.current;
    handoff.current =
      start > 0 && end <= value.length
        ? {
            before: value.slice(0, start),
            after: value.slice(end),
            next: '',
            cleared: false,
          }
        : null;
  }, []);

  const onSelectionChange = useCallback(
    ({ nativeEvent: { selection: range } }: TextInputSelectionChangeEvent) => {
      selection.current = range;
      const sent = handoff.current;
      if (sent && range.start === range.end && range.end <= sent.next.length)
        handoff.current = null;
    },
    [],
  );

  const onChangeText = useCallback(
    (value: string) => {
      const sent = handoff.current;
      // A backspace can also undo the first insertion before the native reset.
      const replacing = sent?.next || queued.current !== null;
      if (
        sent &&
        value.length >= sent.before.length + sent.after.length + (replacing ? 0 : 1) &&
        value.startsWith(sent.before) &&
        value.endsWith(sent.after)
      ) {
        if (!sent.cleared) {
          // The owner may decline to clear a controlled field. Let React apply
          // its decision before forwarding the latest native value.
          queued.current = value;
          commit();
          return;
        }
        sent.next = value.slice(sent.before.length, value.length - sent.after.length);
        setText(sent.next);
        return;
      }
      handoff.current = null;
      queued.current = null;
      setText(value);
    },
    [setText],
  );

  useLayoutEffect(() => {
    const sent = handoff.current;
    if (sent && !text) sent.cleared = true;
    if (sent?.cleared && text && text !== sent.next) handoff.current = null;
    const edit = queued.current;
    if (edit === null) return;
    queued.current = null;
    if (!sent?.cleared) handoff.current = null;
    onChangeText(edit);
  });

  return { onSubmit, onChangeText, onSelectionChange };
}

function usePlainInput(_text: string, onChangeText: Change) {
  return { onSubmit: undefined, onChangeText, onSelectionChange: undefined };
}

export const useDraftInput = Platform.OS === 'android' ? useAndroidInput : usePlainInput;
