import { fireEvent, render } from '@testing-library/react-native';
import { Text } from 'react-native';
import { StoryViewer, useStoryViewerInsets } from '../chat-people';
import { BloomThemeProvider } from '../theme/BloomThemeProvider';

function Insets() {
  const { top, bottom } = useStoryViewerInsets();
  return <Text>{`${top}:${bottom}`}</Text>;
}

function viewer(paused = false) {
  const pause = jest.fn();
  const next = jest.fn();
  const ui = render(
    <BloomThemeProvider mode="dark">
      <Insets />
      <StoryViewer
        testID="story"
        stories={[{ id: 'one' }]}
        index={0}
        name="Ada"
        time="2 min"
        overlay={<Insets />}
        paused={paused}
        onPauseChange={pause}
        onNext={next}
        progress={0.4}
        onLike={() => {}}
      />
    </BloomThemeProvider>,
  );
  return { pause, next, ui };
}

it('publishes the measured header and composer only to the active story', () => {
  const { ui } = viewer();
  fireEvent(ui.getByTestId('story-free-area'), 'layout', {
    nativeEvent: { layout: { y: 84, width: 320, height: 450 } },
  });
  const viewport = ui.getByTestId('story-composer-scroll');
  fireEvent(viewport, 'layout', { nativeEvent: { layout: { height: 74, width: 320 } } });
  expect(ui.getByText('84:74')).toBeTruthy();
  expect(ui.getByText('0:0')).toBeTruthy();
  fireEvent(viewport, 'layout', { nativeEvent: { layout: { height: 126, width: 320 } } });
  expect(ui.getByText('84:126')).toBeTruthy();
});

it.each([true, false])('leaves a pre-existing pause alone after a hold (paused = %s)', (paused) => {
  const { ui, pause, next } = viewer(paused);
  const button = ui.getByTestId('story-next');
  fireEvent(button, 'longPress');
  fireEvent(button, 'pressOut');
  expect(pause.mock.calls).toEqual(paused ? [] : [[true], [false]]);
  expect(next).not.toHaveBeenCalled();
});
