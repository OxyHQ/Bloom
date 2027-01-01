import { act, render } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { NativeFittedText } from '../FittedText';

describe('fitting native multiline text', () => {
  it('rounds the longest line outwards and measures again when the available width or text changes', () => {
    const onTextLayout = jest.fn();
    const paragraph = (width: number, body: string) => (
      <NativeFittedText constraintWidth={width} testID="text" onTextLayout={onTextLayout}>
        {body}
      </NativeFittedText>
    );
    const { getByTestId, rerender } = render(paragraph(220, 'One line\nAnother'));
    const node = () => getByTestId('text');
    const fittedWidth = () => StyleSheet.flatten(node().props.style)?.width;
    const measure = (...widths: number[]) => {
      act(() =>
        node().props.onTextLayout({ nativeEvent: { lines: widths.map((width) => ({ width })) } }),
      );
    };
    expect(fittedWidth()).toBeUndefined();
    measure(82.2, 45);
    expect(fittedWidth()).toBe(83);
    measure(81, 45);
    expect(fittedWidth()).toBe(83);
    expect(onTextLayout).toHaveBeenCalledTimes(2);
    rerender(paragraph(310, 'One line\nAnother'));
    expect(fittedWidth()).toBeUndefined();
    measure(89, 63);
    expect(fittedWidth()).toBe(89);
    rerender(paragraph(310, 'Short'));
    measure(32);
    expect(fittedWidth()).toBeUndefined();
  });

  it('honors an explicit text width', () => {
    const { getByTestId } = render(
      <NativeFittedText constraintWidth={240} style={{ width: 160 }} testID="text" />,
    );
    const node = getByTestId('text');
    expect(StyleSheet.flatten(node.props.style)?.width).toBe(160);
    expect(node.props.onTextLayout).toBeUndefined();
  });
});
