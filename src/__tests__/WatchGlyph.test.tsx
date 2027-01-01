import { render } from '@testing-library/react-native';
import { Path } from 'react-native-svg';
import { OxyWatch } from '../icons/oxy/OxyWatch';
import { OxyWatchFill } from '../icons/oxy/OxyWatchFill';

it('keeps the same Watch screen and highlight when the selection moves away', () => {
  const filled = render(<OxyWatchFill />).UNSAFE_getByType(Path).props.d as string;
  const outline = render(<OxyWatch />).UNSAFE_getByType(Path).props.d as string;
  const [, rim, reflection] = filled.split('M');
  expect(rim).toBeTruthy();
  expect(reflection).toBeTruthy();
  expect(outline.split('M')).toEqual([
    '',
    rim,
    expect.stringMatching(/^[\d.]+ [\d.]+C.+Z$/),
    reflection,
  ]);
});
