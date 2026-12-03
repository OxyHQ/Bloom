import { render } from '@testing-library/react-native';
import { View } from 'react-native';
import { ImageMessage } from '../message-media';
import { BloomThemeProvider } from '../theme/BloomThemeProvider';
import { findHost } from './support/rendered-style';
import { createYogaHostRenderer } from './support/yoga-host-tree';

let yoga: ReturnType<typeof createYogaHostRenderer>;
beforeAll(() => {
  yoga = createYogaHostRenderer();
}, 120_000);
afterAll(() => yoga?.dispose());

it.each([
  // Parent width, photo aspect, expected width and height.
  [185, 2, 185, 92.5],
  [300, 2, 240, 120],
  [185, 0.5, 140, 280],
  [95, 0.5, 95, 190],
])('keeps the following message in place at width %i and aspect %f', (width, ratio, w, h) => {
  const content = (source?: string) => (
    <BloomThemeProvider>
      <View testID="turn" style={{ width }}>
        <ImageMessage
          source={source}
          onPress={source ? jest.fn() : undefined}
          aspectRatio={ratio}
          maxWidth={240}
          maxHeight={280}
          testID="photo"
        />
        <View testID="next" style={{ height: 24 }} />
      </View>
    </BloomThemeProvider>
  );
  const view = render(content());
  const layout = () => {
    const turn = findHost(view.toJSON(), 'turn');
    if (!turn) throw new Error('Missing conversation');
    return yoga.layout(turn, false, 40, true);
  };
  const before = layout();
  expect(before.get('photo-frame')).toMatchObject({ width: w, height: h });
  expect(before.get('next')?.y).toBe(h);
  view.rerender(content('data:image/gif;base64,R0lGODlhAQABAIAAAP///wAAACwAAAAAAQABAAACAkQBADs='));
  const after = layout();
  expect(after.get('photo-frame')).toEqual(before.get('photo-frame'));
  expect(after.get('next')).toEqual(before.get('next'));
});
