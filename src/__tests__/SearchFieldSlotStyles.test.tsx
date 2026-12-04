import React from 'react';
import { View } from 'react-native';
import { render, fireEvent } from '@testing-library/react-native';
import { BloomThemeProvider } from '../theme/BloomThemeProvider';
import { Search } from '../search';
import { FloatingControlScope } from '../layout/FloatingControlScope';
import { InputPlate } from '../text-field/InputPlate';
import { resolvedStyle } from './support/rendered-style';
const CHROME = {
  borderWidth: 1,
  borderColor: '#abcdef',
  borderRadius: 14,
  backgroundColor: '#eef0f1',
};
const field = (disabled = false, invalid = false) => (
  <BloomThemeProvider>
    <Search
      label="Find"
      value="query"
      disabled={disabled}
      invalid={invalid}
      containerStyle={{ width: 360, marginTop: 8 }}
      fieldStyle={{ height: 44, paddingLeft: 12, paddingRight: 12 }}
      fieldChromeStyle={CHROME}
    />
  </BloomThemeProvider>
);
it('puts container, layout and surface styles on distinct native hosts', () => {
  const api = render(field());
  const views = api.UNSAFE_getAllByType(View).map((node) => resolvedStyle(node.props.style));
  expect(views.some((s) => s.width === 360 && s.marginTop === 8)).toBe(true);
  expect(views.some((s) => s.height === 44 && s.paddingLeft === 12 && s.paddingRight === 12)).toBe(
    true,
  );
  expect(
    views.some(
      (s) =>
        s.position === 'absolute' &&
        s.borderWidth === 1 &&
        s.borderRadius === 14 &&
        s.backgroundColor === '#eef0f1',
    ),
  ).toBe(true);
  expect(api.getByLabelText('Find').props.value).toBe('query');
});
it('preserves focus, invalid and disabled state paint over the resting surface recipe', () => {
  const api = render(field());
  const chrome = () =>
    api
      .UNSAFE_getAllByType(View)
      .map((node) => resolvedStyle(node.props.style))
      .find((s) => s.position === 'absolute' && s.borderRadius === 14)!;
  expect(chrome().borderColor).toBe('#abcdef');
  fireEvent(api.getByLabelText('Find'), 'focus', {});
  expect(chrome().borderColor).not.toBe('#abcdef');
  api.rerender(field(true));
  expect(chrome().backgroundColor).not.toBe('#eef0f1');
  expect(api.getByLabelText('Find').props.editable).toBe(false);
  api.rerender(field(false, true));
  expect(chrome().backgroundColor).not.toBe('#eef0f1');
  expect(api.getByLabelText('Find').props['aria-invalid']).toBe(true);
});

it('uses the composer plate by default and keeps its editable search and clear action', () => {
  const change = jest.fn();
  const clear = jest.fn();
  const ui = render(
    <BloomThemeProvider>
      <Search label="Find" value="Mira" onValueChange={change} onClearText={clear} />
    </BloomThemeProvider>,
  );
  expect(ui.UNSAFE_getAllByType(InputPlate)).toHaveLength(1);
  expect(ui.queryByTestId('text-field-paint')).toBeNull();
  fireEvent.changeText(ui.getByDisplayValue('Mira'), 'Pepe');
  expect(change).toHaveBeenCalledWith('Pepe');
  fireEvent.press(ui.getByTestId('searchTextInputClearBtn'));
  expect(clear).toHaveBeenCalledTimes(1);
});

it('sizes a floating bottom toolbar field to the same compact row as the composer', () => {
  const api = render(
    <BloomThemeProvider>
      <FloatingControlScope bottomToolbar size="lg">
        <Search label="Find" />
      </FloatingControlScope>
    </BloomThemeProvider>,
  );
  const views = api.UNSAFE_getAllByType(View);
  expect(views.some((view) => resolvedStyle(view.props.style).minHeight === 52)).toBe(true);
  expect(api.UNSAFE_getAllByType(InputPlate)).toHaveLength(1);
});

it('keeps cancel separate from clearing a query and restores the resting footer', () => {
  const clear = jest.fn();
  const api = render(
    <BloomThemeProvider>
      <FloatingControlScope bottomToolbar size="md">
        <Search label="Find" value="foo" onClearText={clear} closeLabel="Exit search" />
      </FloatingControlScope>
    </BloomThemeProvider>,
  );
  expect(api.queryByLabelText('Exit search')).toBeNull();
  fireEvent(api.getByLabelText('Find'), 'focus', { nativeEvent: {} });
  expect(api.getByTestId('searchTextInputClearBtn')).toBeTruthy();
  fireEvent.press(api.getByLabelText('Exit search'));
  expect(clear).toHaveBeenCalledTimes(1);
  expect(api.queryByLabelText('Exit search')).toBeNull();
});
