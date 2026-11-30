/**
 * Swift's failable `URL(string:)` (`none` where JS's `new URL(s)` throws) and
 * `@Environment(\.openURL)`, which opens a link with React Native's `Linking`.
 */

// A module, so its names are its own (tsc checks the tests together).
export {};

const mockOpenURL = jest.fn(() => Promise.resolve(true));
jest.mock('react-native', () => ({
  ...jest.requireActual('react-native'),
  Linking: { openURL: mockOpenURL },
}));

// Required, not imported: see bloom.cost.test.tsx.
const m = require('./packages/format-app/Sources/App/Links.bloom') as {
  pathOf: (text: string) => string;
};
const { openURLAction } = require('@oxy.so/bloom-language') as {
  openURLAction: (
    url: { absoluteString: string },
    completion?: (accepted: boolean) => void,
  ) => void;
};

it('reads a URL as Swift does: none where it is not one', () => {
  expect(m.pathOf('https://mention.org/jobs/42?ref=feed')).toBe('/jobs/42');
  expect(m.pathOf('not a url')).toBe('');
  expect(m.pathOf('')).toBe('');
});

it('opens a link with the system', () => {
  openURLAction({ absoluteString: 'https://mention.org/help' });
  expect(mockOpenURL).toHaveBeenCalledWith('https://mention.org/help');
});

it('tells the completion whether the system opened the link', async () => {
  const told: boolean[] = [];
  openURLAction({ absoluteString: 'https://mention.org/ok' }, (accepted) => told.push(accepted));
  mockOpenURL.mockImplementationOnce(() => Promise.reject(new Error('no app')));
  openURLAction({ absoluteString: 'weird://x' }, (accepted) => told.push(accepted));
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(told).toEqual([true, false]);
});

it('compiles the completion form into the action call', () => {
  const m2 = require('./packages/format-app/Sources/App/Links.bloom') as { JoinLink: unknown };
  expect(typeof m2.JoinLink).toBe('function');
});
