import { act, render } from '@testing-library/react-native';
import { AppState, Platform, type AppStateStatus } from 'react-native';
import { StorySticker } from '../chat-people';
import { BloomThemeProvider } from '../theme/BloomThemeProvider';

const mockActive = new Set<number>();
const mockData: Record<1 | 3, { value: { x: number; y: number; z: number } }> = {
  1: { value: { x: 0, y: 0, z: 0 } },
  3: { value: { x: 0, y: 0, z: 9.81 } },
};
const mockSamples = new Set<() => void>();
let mockReduced = false;
jest.mock('../hooks/use-prefers-reduced-motion', () => ({
  usePrefersReducedMotion: () => mockReduced,
}));
jest.mock('react-native-reanimated', () => {
  const React = jest.requireActual<typeof import('react')>('react');
  const base = jest.requireActual('../../__mocks__/react-native-reanimated');
  return {
    ...base,
    __esModule: true,
    SensorType: { ACCELEROMETER: 1, GRAVITY: 3 },
    useAnimatedSensor: (kind: 1 | 3) => {
      React.useEffect(() => {
        mockActive.add(kind);
        return () => {
          mockActive.delete(kind);
        };
      }, [kind]);
      return { sensor: mockData[kind] };
    },
    useAnimatedReaction: (
      read: () => boolean,
      react: (value: boolean, previous: boolean | null) => void,
    ) => {
      React.useEffect(() => {
        let before: boolean | null = null;
        const observe = () => {
          const value = read();
          react(value, before);
          before = value;
        };
        observe();
        mockSamples.add(observe);
        return () => {
          mockSamples.delete(observe);
        };
      }, [read, react]);
    },
  };
});

function sample(z: number) {
  act(() => {
    mockData[1].value = { x: 0, y: 0, z };
    for (const read of mockSamples) read();
  });
}

const print = (paused: boolean, interactive = true) => (
  <BloomThemeProvider mode="light">
    <StorySticker
      layer={{ kind: 'photo', image: 'file:///mountain', photo: { frame: 'polaroid' } }}
      interactive={interactive}
      paused={paused}
    />
  </BloomThemeProvider>
);

afterEach(() => {
  AppState.currentState = 'active';
  Platform.OS = 'ios';
  mockReduced = false;
  jest.restoreAllMocks();
});

it.each(['android', 'ios'] as const)(
  'uses the 2.5 g threshold on %s and unsubscribes as soon as the print develops',
  (os) => {
    Platform.OS = os;
    // Android exposes linear acceleration and gravity separately.
    const g = os === 'android' ? 9.81 : 0;
    sample(30);
    const tree = render(print(false));
    expect(mockActive).toEqual(new Set(os === 'android' ? [1, 3] : [1]));
    expect(tree.getByText('Shake or hold to reveal')).toBeTruthy();
    sample(23 - g);
    expect(tree.getByText('Shake or hold to reveal')).toBeTruthy();
    sample(25 - g);
    expect(tree.queryByText('Shake or hold to reveal')).toBeNull();
    expect(mockActive.size).toBe(0);
  },
);

it('does not listen while editing, paused, in the background, or with reduced motion', () => {
  const listeners: Array<(status: AppStateStatus) => void> = [];
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_event, listener) => {
    listeners.push(listener);
    return { remove: jest.fn() };
  });
  sample(0);
  const tree = render(print(false, false));
  expect(mockActive.size).toBe(0);
  tree.rerender(print(true));
  expect(mockActive.size).toBe(0);
  tree.rerender(print(false));
  expect(mockActive.size).toBe(1);
  act(() => {
    AppState.currentState = 'background';
    for (const listen of listeners) listen('background');
  });
  expect(mockActive.size).toBe(0);
  mockReduced = true;
  AppState.currentState = 'active';
  tree.rerender(print(false));
  expect(mockActive.size).toBe(0);
  expect(tree.getByText('Hold to reveal')).toBeTruthy();
});
