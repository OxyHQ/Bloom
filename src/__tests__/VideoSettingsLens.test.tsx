import { act, render } from '@testing-library/react-native';
import { AccessibilityInfo, Platform } from 'react-native';
import { BloomThemeProvider } from '../theme/BloomThemeProvider';
import { VideoControls } from '../video-controls';
import { lens } from './lens-stub';

jest.mock('../floating/lens/native-lens', () => {
  const { stubLens } = jest.requireActual('./lens-stub');
  return {
    ...jest.requireActual('../floating/lens/native-lens'),
    getNativeLens: () => stubLens,
    useInLensBase: stubLens.useInLensBase,
    useLensBaseMenu: stubLens.useLensBaseMenu,
  };
});

it('passes real quality choices and persistent compact toggles to the Android lens', () => {
  lens.reset();
  Platform.OS = 'android';
  Object.assign(AccessibilityInfo, { isScreenReaderEnabled: jest.fn().mockResolvedValue(false) });
  const onChange = jest.fn();
  const onLoopChange = jest.fn();
  render(
    <BloomThemeProvider>
      <VideoControls
        playing={false}
        muted
        currentTime={0}
        duration={90}
        onSeek={jest.fn()}
        onPlayingChange={jest.fn()}
        onMutedChange={jest.fn()}
        loop
        onLoopChange={onLoopChange}
        autoplay={false}
        onAutoplayChange={jest.fn()}
        videoHeight={480}
        quality={{
          selected: null,
          onChange,
          options: [
            { id: 'maximum', label: '2160p', height: 2160 },
            { id: 'data', label: '480p', height: 480 },
          ],
        }}
      />
    </BloomThemeProvider>,
  );
  const menu = lens.last;
  const row = (name: string) => menu?.items.find((item) => item.title === name);
  const quality = row('Quality · Auto · 480p');
  expect(quality?.items?.map((item) => item.title)).toEqual(['Auto', '2160p 4K', '480p']);
  expect(row('Loop')).toMatchObject({ checked: true, keepOpen: true });
  expect(row('Autoplay')).toMatchObject({ checked: false, keepOpen: true });
  act(() => menu?.onItemSelect({ nativeEvent: { id: row('Loop')?.id ?? '' } }));
  act(() => menu?.onItemSelect({ nativeEvent: { id: quality?.items?.[1]?.id ?? '' } }));
  expect(onLoopChange.mock.calls).toEqual([[false]]);
  expect(onChange.mock.calls).toEqual([['maximum']]);
});
