import { useCallback, useLayoutEffect, useState } from 'react';
import type { TextInputSelectionChangeEvent } from 'react-native';
import { act, renderHook } from '@testing-library/react-native';
import { useDraftInput } from '../chat-composer/use-draft-input';

jest.mock('react-native', () => ({
  ...jest.requireActual('../../__mocks__/react-native'),
  Platform: { OS: 'android', Version: 36 },
}));

function draft(initial = 'Hola') {
  const edits = jest.fn();
  const commits = jest.fn();
  const { result } = renderHook(() => {
    const [text, setText] = useState(initial);
    const edit = useCallback((value: string) => {
      edits(value);
      setText(value);
    }, []);
    const input = useDraftInput(text, edit);
    useLayoutEffect(() => {
      commits(input.displayText, input.correction);
    });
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
  return { result, edits, commits };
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

it('keeps a rapid insertion at offset zero separate from the sent suffix', () => {
  const { result, edits } = draft();
  act(() => result.current.select(0));
  act(() => {
    result.current.submit();
    result.current.setText('');
    result.current.edit('AHola');
    result.current.select(1);
    result.current.edit('AdHola');
    result.current.select(2);
  });
  expect(edits.mock.calls).toEqual([['Ad']]);
  act(() => {
    result.current.edit('AdiHola');
    result.current.select(3);
  });
  expect(result.current.text).toBe('Adi');
});

it('preserves an intentional paste ending in the previous message after a reset at zero', () => {
  const { result } = draft();
  act(() => result.current.select(0));
  act(() => {
    result.current.submit();
    result.current.setText('');
  });
  // The caret was already at zero. Android emits no selection event for this reset.
  act(() => {
    result.current.edit('Otra vez Hola');
    result.current.select(13);
  });
  expect(result.current.text).toBe('Otra vez Hola');
});

it('accepts a selection starting at zero and an undo before native text settles', () => {
  const { result } = draft('Hi there');
  act(() => result.current.select(0, 2));
  act(() => {
    result.current.submit();
    result.current.setText('');
    result.current.edit('AB there');
    result.current.select(2);
  });
  expect(result.current.text).toBe('AB');
  act(() => {
    result.current.edit('A there');
    result.current.select(1);
  });
  expect(result.current.text).toBe('A');
  act(() => {
    result.current.edit(' there');
    result.current.select(0);
  });
  expect(result.current.text).toBe('');
});

it('keeps leading edits intact if a controlled composer declined the send', () => {
  const { result } = draft();
  act(() => result.current.select(0));
  act(() => {
    result.current.submit();
    result.current.edit('¡Hola');
    result.current.select(1);
  });
  expect(result.current.text).toBe('¡Hola');
});

it('keeps matching the old suffix when a caret event arrives after the edit commits', () => {
  const { result } = draft();
  act(() => result.current.select(0));
  act(() => {
    result.current.submit();
    result.current.setText('');
  });
  act(() => result.current.edit('AHola'));
  expect(result.current.text).toBe('A');
  act(() => result.current.select(1));
  act(() => result.current.edit('AdHola'));
  expect(result.current.text).toBe('Ad');
  act(() => result.current.select(2));
  act(() => result.current.edit('Adi'));
  expect(result.current.text).toBe('Adi');
});

it('commits a shortened draft and the corrected caret together, then releases native selection', () => {
  const { result, commits } = draft('Primer');
  act(() => result.current.select(0));
  act(() => {
    result.current.submit();
    result.current.setText('');
  });
  commits.mockClear();
  act(() => result.current.edit('EnPrimer'));
  expect(commits.mock.calls).toEqual([
    ['En', { start: 2, end: 2 }],
    ['En', undefined],
  ]);
  act(() => result.current.select(2));
  act(() => result.current.edit('Entrada'));
  expect(commits).toHaveBeenLastCalledWith('Entrada', undefined);
  expect(result.current.text).toBe('Entrada');
});

it('lets an unrelated edit supersede a stale native insertion within one send batch', () => {
  const { result, edits, commits } = draft();
  act(() => result.current.select(0));
  act(() => {
    result.current.submit();
    result.current.setText('');
    result.current.edit('AHola');
    result.current.edit('B');
  });
  expect(edits.mock.calls).toEqual([['B']]);
  expect(result.current.text).toBe('B');
  expect(commits).toHaveBeenLastCalledWith('B', undefined);
});
