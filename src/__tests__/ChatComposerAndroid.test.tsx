import { useCallback, useState } from 'react';
import type { TextInputSelectionChangeEvent } from 'react-native';
import { act, renderHook } from '@testing-library/react-native';
import { useDraftInput } from '../chat-composer/use-draft-input';

jest.mock('react-native', () => ({
  ...jest.requireActual('../../__mocks__/react-native'),
  Platform: { OS: 'android', Version: 36 },
}));

function draft(initial = 'Hola') {
  const edits = jest.fn();
  const { result } = renderHook(() => {
    const [text, setText] = useState(initial);
    const edit = useCallback((value: string) => {
      edits(value);
      setText(value);
    }, []);
    const input = useDraftInput(text, edit);
    return {
      text,
      edit: input.onChangeText,
      select: (start: number, end = start) =>
        input.onSelectionChange?.({
          nativeEvent: { selection: { start, end } },
        } as TextInputSelectionChangeEvent),
      submit: () => input.onSubmit?.(text),
      setText,
    };
  });
  act(() => result.current.select(initial.length));
  return { result, edits };
}

it('separates the next Android edits from a send before React has committed the reset', () => {
  const { result, edits } = draft();
  act(() => {
    result.current.submit();
    result.current.setText('');
    result.current.edit('HolaA');
    result.current.select(5);
    result.current.edit('HolaAd');
    result.current.select(6);
  });
  expect(edits.mock.calls).toEqual([['Ad']]);
  expect(result.current.text).toBe('Ad');
  act(() => result.current.edit('HolaAdiós'));
  expect(result.current.text).toBe('Adiós');
  act(() => result.current.select(5));
  act(() => result.current.edit('HolaAdiós'));
  expect(result.current.text).toBe('HolaAdiós');
});

it('keeps a real repeated prefix or paste after native reset acknowledgment', () => {
  const { result } = draft();
  act(() => {
    result.current.submit();
    result.current.setText('');
  });
  act(() => result.current.select(0));
  act(() => result.current.edit('Hola otra vez'));
  expect(result.current.text).toBe('Hola otra vez');
});

it('uses the selection captured on send, including emoji and multi-line paste', () => {
  const { result } = draft('Hi 🍵 world');
  act(() => {
    result.current.select(3, 5);
    result.current.submit();
    result.current.setText('');
  });
  act(() => result.current.edit('Hi Dos\nlíneas📝 world'));
  expect(result.current.text).toBe('Dos\nlíneas📝');
});

it('keeps the entire input if the owner rejects submission or restores it on failure', () => {
  const { result } = draft();
  act(() => {
    result.current.submit();
    result.current.edit('Hola mundo');
  });
  expect(result.current.text).toBe('Hola mundo');
  act(() => {
    result.current.select(10);
    result.current.submit();
    result.current.setText('');
  });
  act(() => result.current.setText('Hola mundo'));
  act(() => result.current.edit('Hola mundo!'));
  expect(result.current.text).toBe('Hola mundo!');
});

it('preserves a fresh edit without any trace of the previous text', () => {
  const { result } = draft();
  act(() => {
    result.current.submit();
    result.current.setText('');
    result.current.edit('Diferente');
  });
  expect(result.current.text).toBe('Diferente');
});

it('never resurrects a sent draft when the user deletes the only new letter', () => {
  const { result } = draft();
  act(() => {
    result.current.submit();
    result.current.setText('');
  });
  act(() => result.current.edit('HolaA'));
  act(() => result.current.edit('Hola'));
  expect(result.current.text).toBe('');
});
