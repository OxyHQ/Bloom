/**
 * One scale for every control that sits on a line with others: at each size a Button, a TextField and a
 * SegmentedControl's track are one height (24, 32, 36, 44), so a row of mixed controls lines up, as
 * Apple's `controlSize` does. `xs` was three heights: Button 24, TextField 28 and the segmented
 * track 28 (a 20 segment plus 4 of track padding on each side).
 */
import { render } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { BUTTON_GEOMETRY } from '../button/shared';
import { TEXT_FIELD_GEOMETRY } from '../text-field/shared';
import {
  SegmentedControl,
  SegmentedControlItem,
  SegmentedControlItemText,
} from '../segmented-control';
import { BloomThemeProvider } from '../theme/BloomThemeProvider';

jest.mock('react-native-reanimated', () => ({
  __esModule: true,
  ...jest.requireActual('../../__mocks__/react-native-reanimated'),
  ReduceMotion: { System: 'system', Always: 'always', Never: 'never' },
}));

const SIZES = ['xs', 'sm', 'md', 'lg'] as const;
const SCALE = { xs: 24, sm: 32, md: 36, lg: 44 } as const;

it.each(SIZES)('a %s Button, TextField and segmented track are one height', (size) => {
  expect(BUTTON_GEOMETRY[size].height).toBe(SCALE[size]);
  expect(TEXT_FIELD_GEOMETRY[size].height).toBe(SCALE[size]);
  const screen = render(
    <BloomThemeProvider mode="light">
      <SegmentedControl
        label="View"
        type="radio"
        value="a"
        onValueChange={() => {}}
        size={size}
        testID="track"
      >
        <SegmentedControlItem value="a">
          <SegmentedControlItemText>A</SegmentedControlItemText>
        </SegmentedControlItem>
        <SegmentedControlItem value="b">
          <SegmentedControlItemText>B</SegmentedControlItemText>
        </SegmentedControlItem>
      </SegmentedControl>
    </BloomThemeProvider>,
  );
  expect(StyleSheet.flatten(screen.getByTestId('track').props.style)?.height).toBe(SCALE[size]);
});
