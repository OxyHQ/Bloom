import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { Platform, type TextInputSelectionChangeEvent } from 'react-native';

type Range = { start: number; end: number };
type Handoff = { before: string; after: string; next: string; cleared: boolean };
type Edit = { raw: string; inserted: string; previous: string; trailing: boolean };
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
  const [pending, setPending] = useState<Edit | null>(null);
  const queued = useRef(false);

  const onSubmit = useCallback((value: string) => {
    const { start, end } = selection.current;
    handoff.current =
      start >= 0 && start <= end && end <= value.length && (start > 0 || end < value.length)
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
      // Without a leading prefix, the caret is at the same index before and
      // after reconciliation. Its position alone cannot acknowledge the reset.
      if (sent?.before && range.start === range.end && range.end <= sent.next.length)
        handoff.current = null;
    },
    [],
  );

  const onChangeText = useCallback(
    (value: string) => {
      const sent = handoff.current;
      // A backspace can also undo the first insertion before the native reset.
      const replacing = sent?.next || queued.current;
      if (
        sent &&
        value.length >= sent.before.length + sent.after.length + (replacing ? 0 : 1) &&
        value.startsWith(sent.before) &&
        value.endsWith(sent.after)
      ) {
        const inserted = value.slice(sent.before.length, value.length - sent.after.length);
        // Wait for the owner to accept the reset. At offset zero we also need
        // the caret from this edit to distinguish a paste from a stale suffix.
        if (!sent.cleared || sent.after) {
          queued.current = true;
          setPending({ raw: value, inserted, previous: sent.next, trailing: !!sent.after });
          return;
        }
        sent.next = inserted;
        setText(sent.next);
        return;
      }
      handoff.current = null;
      if (queued.current) {
        queued.current = false;
        setPending(null);
      }
      setText(value);
    },
    [setText],
  );

  useLayoutEffect(() => {
    const sent = handoff.current;
    if (sent && !text) sent.cleared = true;
    if (sent?.cleared && text && text !== sent.next) handoff.current = null;
    if (!pending || !queued.current) return;
    queued.current = false;
    setPending(null);
    // Clearing a field with the caret already at zero emits no Android
    // selection event. A real paste ends beyond the retained suffix.
    if (!sent?.cleared || (!sent.before && selection.current.end > pending.inserted.length)) {
      handoff.current = null;
      setText(pending.raw);
      return;
    }
    sent.next = pending.inserted;
    setText(sent.next);
  });

  // Reconcile the native text and caret together. Rendering the old controlled
  // value for even one commit can move the caret ahead of a rapid second edit.
  const adjust = pending?.trailing && pending.previous === text;
  const displayText = adjust ? pending.inserted : text;
  const correction = adjust ? { start: displayText.length, end: displayText.length } : undefined;
  return { onSubmit, onChangeText, onSelectionChange, correction, displayText };
}

function usePlainInput(displayText: string, onChangeText: Change) {
  return {
    onSubmit: undefined,
    onChangeText,
    onSelectionChange: undefined,
    correction: undefined,
    displayText,
  };
}

export const useDraftInput = Platform.OS === 'android' ? useAndroidInput : usePlainInput;
