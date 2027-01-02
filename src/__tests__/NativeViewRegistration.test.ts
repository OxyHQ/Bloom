// Fast Refresh re-evaluates the JS component, but React Native keeps its view registry.
const mockRegister = jest.fn((name: string) => name);
const mockConfig = jest.fn((name: string): object | null => ({ name }));
jest.mock('react-native', () => ({
  __esModule: true,
  ...jest.requireActual('../../__mocks__/react-native'),
  Platform: { OS: 'android', Version: 35 },
  UIManager: { getViewManagerConfig: (name: string) => mockConfig(name) },
  requireNativeComponent: (name: string) => mockRegister(name),
}));

function refresh() {
  jest.isolateModules(() => {
    const {
      isPredictiveBackAvailable,
    } = require('../panel-routing/expo-router/PredictiveBackHost');
    const { isPredictiveOverlayBackAvailable } = require('../overlay/use-predictive-overlay-back');
    expect(isPredictiveBackAvailable()).toBe(true);
    expect(isPredictiveOverlayBackAvailable()).toBe(true);
  });
}

it('registers each Android Back view once even when the native bindings reload', () => {
  refresh();
  refresh();
  expect(mockRegister.mock.calls).toEqual([
    ['BloomPredictiveBackHost'],
    ['BloomPredictiveOverlayBack'],
  ]);
});

it('does not register a view on an older binary or cache a failed availability probe', () => {
  const { optionalNativeView } = require('../platform-surface/native-view');
  const name = 'BloomNativeViewProbe';
  mockConfig.mockReturnValueOnce(null).mockImplementationOnce(() => {
    throw new Error('Unavailable view manager');
  });
  expect(optionalNativeView(name)).toBeNull();
  expect(optionalNativeView(name)).toBeNull();
  expect(mockRegister).not.toHaveBeenCalledWith(name);
  expect(optionalNativeView(name)).toBe(name);
});
