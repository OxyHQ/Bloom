/** @jest-environment jsdom */
import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import { Carousel, CarouselItem } from '../carousel';
import { BloomThemeProvider } from '../theme/BloomThemeProvider';

jest.mock('../styles/platform', () => ({
  ...jest.requireActual('../styles/platform'),
  IS_WEB: true,
}));

const mockScrollTo = jest.fn();
const mockTrack = document.createElement('div');
let extent = 1200;
Object.defineProperty(mockTrack, 'scrollWidth', { get: () => extent });
jest.mock('react-native', () => {
  const ReactModule = jest.requireActual('react');
  const ScrollView = ReactModule.forwardRef((props: React.PropsWithChildren, ref: unknown) => {
    ReactModule.useImperativeHandle(ref, () => ({
      scrollTo: mockScrollTo,
      getScrollableNode: () => mockTrack,
    }));
    return ReactModule.createElement('ScrollView', props, props.children);
  });
  return { ...jest.requireActual('react-native'), ScrollView };
});

function gallery(inset: number) {
  return (
    <BloomThemeProvider mode="light">
      <Carousel accessibilityLabel="Art" inset={inset} gap={8} showDots={false}>
        {Array.from({ length: 7 }, (_, index) => (
          <CarouselItem key={index} testID={`card-${index}`} width={160}>
            <></>
          </CarouselItem>
        ))}
      </Carousel>
    </BloomThemeProvider>
  );
}
const layout = (x: number, width: number) => ({
  nativeEvent: { layout: { x, y: 0, width, height: 80 } },
});

it('advances to the next slide when only responsive side padding changes the web scroll extent', () => {
  extent = 1200;
  const tree = render(gallery(16));
  const track = tree.UNSAFE_getByType('ScrollView' as unknown as React.ComponentType);
  act(() => {
    fireEvent(track, 'layout', layout(0, 1168));
    fireEvent(track, 'contentSizeChange', 1200, 80);
    for (let i = 0; i < 7; i++)
      fireEvent(tree.getByTestId(`card-${i}`), 'layout', layout(16 + i * 168, 160));
  });

  // ResizeObserver's content box did not change; only the 16px padding grew to 216px.
  extent = 1600;
  tree.rerender(gallery(216));
  act(() => {
    for (let i = 0; i < 7; i++)
      fireEvent(tree.getByTestId(`card-${i}`), 'layout', layout(216 + i * 168, 160));
  });
  fireEvent.press(tree.getByLabelText('Next slide'));
  expect(mockScrollTo).toHaveBeenLastCalledWith({ x: 168, animated: true });

  // A delayed RNW measurement cannot replace the browser's current scrollWidth either.
  fireEvent(track, 'contentSizeChange', 1200, 80);
  fireEvent.press(tree.getByLabelText('Next slide'));
  expect(mockScrollTo).toHaveBeenLastCalledWith({ x: 168, animated: true });
});
