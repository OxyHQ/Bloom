import React from 'react';
import { Platform, Text } from 'react-native';
import { render, act, waitFor } from '@testing-library/react-native';

import { BloomThemeProvider } from '../theme/BloomThemeProvider';
import { useBloomTheme } from '../theme/use-theme';
import type { BloomThemeStorage, PersistedThemeState } from '../theme/persistence';

function Display() {
  const ctx = useBloomTheme();
  return (
    <>
      <Text testID="mode">{ctx.mode}</Text>
      <Text testID="preset">{ctx.colorPreset}</Text>
    </>
  );
}

function createSyncStorage(initial?: PersistedThemeState): BloomThemeStorage & {
  store: Record<string, string>;
} {
  const store: Record<string, string> = {};
  if (initial) {
    store['bloom-theme'] = JSON.stringify(initial);
  }
  return {
    store,
    getItem: (key) => (key in store ? store[key]! : null),
    setItem: (key, value) => {
      store[key] = value;
    },
    removeItem: (key) => {
      delete store[key];
    },
  };
}

function createAsyncStorage(initial?: PersistedThemeState): BloomThemeStorage & {
  store: Record<string, string>;
} {
  const store: Record<string, string> = {};
  if (initial) {
    store['bloom-theme'] = JSON.stringify(initial);
  }
  return {
    store,
    getItem: (key) => Promise.resolve(key in store ? store[key]! : null),
    setItem: (key, value) => {
      store[key] = value;
      return Promise.resolve();
    },
  };
}

describe('BloomThemeProvider — persistence', () => {
  it.each(['web', 'ios'] as const)(
    'hydrates from explicit sync storage before first paint on %s',
    (os) => {
      const before = Platform.OS;
      try {
        Platform.OS = os;
        const storage = createSyncStorage({ mode: 'dark', colorPreset: 'blue' });
        const { getByTestId } = render(
          <BloomThemeProvider persistKey="bloom-theme" storage={storage}>
            <Display />
          </BloomThemeProvider>,
        );
        expect(getByTestId('mode').props.children).toBe('dark');
        expect(getByTestId('preset').props.children).toBe('blue');
      } finally {
        Platform.OS = before;
      }
    },
  );

  it('falls back to defaults when storage is empty', () => {
    const storage = createSyncStorage();

    const { getByTestId } = render(
      <BloomThemeProvider
        persistKey="bloom-theme"
        storage={storage}
        defaultMode="light"
        defaultColorPreset="teal"
      >
        <Display />
      </BloomThemeProvider>,
    );

    expect(getByTestId('mode').props.children).toBe('light');
    expect(getByTestId('preset').props.children).toBe('teal');
  });

  it('writes through to storage when setMode is called', async () => {
    const storage = createSyncStorage();

    function Controls() {
      const ctx = useBloomTheme();
      return <Text testID="trigger" onPress={() => ctx.setMode('dark')} />;
    }

    const { getByTestId } = render(
      <BloomThemeProvider persistKey="bloom-theme" storage={storage}>
        <Display />
        <Controls />
      </BloomThemeProvider>,
    );

    await act(async () => {
      getByTestId('trigger').props.onPress();
    });

    expect(getByTestId('mode').props.children).toBe('dark');
    expect(JSON.parse(storage.store['bloom-theme']!)).toMatchObject({ mode: 'dark' });
  });

  it('writes through to storage when setColorPreset is called', async () => {
    const storage = createSyncStorage();

    function Controls() {
      const ctx = useBloomTheme();
      return <Text testID="trigger" onPress={() => ctx.setColorPreset('purple')} />;
    }

    const { getByTestId } = render(
      <BloomThemeProvider persistKey="bloom-theme" storage={storage}>
        <Display />
        <Controls />
      </BloomThemeProvider>,
    );

    await act(async () => {
      getByTestId('trigger').props.onPress();
    });

    expect(getByTestId('preset').props.children).toBe('purple');
    expect(JSON.parse(storage.store['bloom-theme']!)).toMatchObject({ colorPreset: 'purple' });
  });

  it('hydrates asynchronously when the storage adapter is async', async () => {
    const storage = createAsyncStorage({ mode: 'dark', colorPreset: 'pink' });
    const read = jest.spyOn(storage, 'getItem');

    const { getByTestId } = render(
      <BloomThemeProvider
        persistKey="bloom-theme"
        storage={storage}
        awaitHydration={false}
        defaultMode="light"
        defaultColorPreset="oxy"
      >
        <Display />
      </BloomThemeProvider>,
    );

    // Before async hydration completes: defaults
    expect(getByTestId('mode').props.children).toBe('light');
    expect(getByTestId('preset').props.children).toBe('oxy');

    // After hydration: persisted values
    await waitFor(() => {
      expect(getByTestId('mode').props.children).toBe('dark');
    });
    expect(getByTestId('preset').props.children).toBe('pink');
    expect(read).toHaveBeenCalledTimes(1);
  });

  it.each(['key', 'adapter'])(
    'ignores a stale pending read after changing the %s',
    async (change) => {
      let complete!: (raw: string) => void;
      const pending = new Promise<string>((resolve) => {
        complete = resolve;
      });
      const saved = JSON.stringify({ mode: 'dark', colorPreset: 'pink' });
      const initial = {
        getItem: (key: string) => (key === 'a' ? pending : saved),
        setItem: jest.fn(),
      };
      const replacement = { getItem: () => saved, setItem: jest.fn() };
      function page(key: string, storage: BloomThemeStorage) {
        return (
          <BloomThemeProvider persistKey={key} storage={storage}>
            <Display />
          </BloomThemeProvider>
        );
      }
      const { getByTestId, rerender } = render(page('a', initial));
      rerender(change === 'key' ? page('b', initial) : page('a', replacement));
      await waitFor(() => expect(getByTestId('preset').props.children).toBe('pink'));
      await act(async () => complete(JSON.stringify({ mode: 'light', colorPreset: 'blue' })));
      expect(getByTestId('preset').props.children).toBe('pink');
      expect(initial.setItem).not.toHaveBeenCalled();
      expect(replacement.setItem).not.toHaveBeenCalled();
    },
  );

  it('releases the first frame with the app defaults if the async adapter rejects', async () => {
    const getItem = jest.fn(async () => {
      throw new Error('storage unavailable');
    });
    const { getByTestId } = render(
      <BloomThemeProvider
        persistKey="bloom-theme"
        storage={{ getItem, setItem: jest.fn() }}
        defaultMode="light"
        defaultColorPreset="teal"
      >
        <Display />
      </BloomThemeProvider>,
    );
    await waitFor(() => expect(getByTestId('mode').props.children).toBe('light'));
    expect(getByTestId('preset').props.children).toBe('teal');
    expect(getItem).toHaveBeenCalledTimes(1);
  });

  it('gates children behind onHydrating when awaitHydration is true', async () => {
    const storage = createAsyncStorage({ mode: 'dark', colorPreset: 'pink' });

    const { queryByTestId, getByTestId } = render(
      <BloomThemeProvider
        persistKey="bloom-theme"
        storage={storage}
        awaitHydration
        onHydrating={<Text testID="loading">loading</Text>}
      >
        <Display />
      </BloomThemeProvider>,
    );

    expect(queryByTestId('loading')).not.toBeNull();
    expect(queryByTestId('mode')).toBeNull();

    await waitFor(() => {
      expect(queryByTestId('mode')).not.toBeNull();
    });
    expect(getByTestId('mode').props.children).toBe('dark');
  });

  it('ignores malformed persisted state', () => {
    const storage: BloomThemeStorage = {
      getItem: () => 'not-json',
      setItem: () => undefined,
    };

    const { getByTestId } = render(
      <BloomThemeProvider
        persistKey="bloom-theme"
        storage={storage}
        defaultMode="light"
        defaultColorPreset="teal"
      >
        <Display />
      </BloomThemeProvider>,
    );

    expect(getByTestId('mode').props.children).toBe('light');
    expect(getByTestId('preset').props.children).toBe('teal');
  });

  it('controlled props win over persisted state', () => {
    const storage = createSyncStorage({ mode: 'dark', colorPreset: 'blue' });

    const { getByTestId } = render(
      <BloomThemeProvider persistKey="bloom-theme" storage={storage} mode="light" colorPreset="oxy">
        <Display />
      </BloomThemeProvider>,
    );

    expect(getByTestId('mode').props.children).toBe('light');
    expect(getByTestId('preset').props.children).toBe('oxy');
  });
});

describe('BloomThemeProvider — resetTheme', () => {
  function Harness({ onReady }: { onReady: (reset: () => void) => void }) {
    const ctx = useBloomTheme();
    React.useEffect(() => {
      onReady(ctx.resetTheme);
    }, [ctx.resetTheme, onReady]);
    return (
      <>
        <Text testID="mode">{ctx.mode}</Text>
        <Text testID="preset">{ctx.colorPreset}</Text>
      </>
    );
  }

  it('restores defaults and clears the persisted entry', async () => {
    const storage = createSyncStorage({ mode: 'dark', colorPreset: 'blue' });
    expect(storage.store['bloom-theme']).toBeDefined();

    let resetFn: (() => void) | undefined;

    const { getByTestId } = render(
      <BloomThemeProvider
        persistKey="bloom-theme"
        storage={storage}
        defaultMode="system"
        defaultColorPreset="oxy"
      >
        <Harness
          onReady={(reset) => {
            resetFn = reset;
          }}
        />
      </BloomThemeProvider>,
    );

    expect(getByTestId('mode').props.children).toBe('dark');
    expect(getByTestId('preset').props.children).toBe('blue');

    await act(async () => {
      resetFn?.();
    });

    expect(getByTestId('mode').props.children).toBe('system');
    expect(getByTestId('preset').props.children).toBe('oxy');

    await waitFor(() => {
      expect(storage.store['bloom-theme']).toBeUndefined();
    });
  });

  it('uses removeItem when the adapter provides it', async () => {
    const removeItem = jest.fn();
    const storage: BloomThemeStorage = {
      getItem: () => JSON.stringify({ mode: 'dark', colorPreset: 'blue' }),
      setItem: () => undefined,
      removeItem,
    };

    let resetFn: (() => void) | undefined;

    render(
      <BloomThemeProvider
        persistKey="bloom-theme"
        storage={storage}
        defaultMode="system"
        defaultColorPreset="oxy"
      >
        <Harness
          onReady={(reset) => {
            resetFn = reset;
          }}
        />
      </BloomThemeProvider>,
    );

    await act(async () => {
      resetFn?.();
    });

    await waitFor(() => {
      expect(removeItem).toHaveBeenCalledWith('bloom-theme');
    });
  });

  it('does nothing when mode is controlled', async () => {
    const storage = createSyncStorage({ mode: 'dark', colorPreset: 'blue' });
    let resetFn: (() => void) | undefined;

    const { getByTestId } = render(
      <BloomThemeProvider
        persistKey="bloom-theme"
        storage={storage}
        mode="dark"
        defaultMode="system"
        defaultColorPreset="oxy"
      >
        <Harness
          onReady={(reset) => {
            resetFn = reset;
          }}
        />
      </BloomThemeProvider>,
    );

    await act(async () => {
      resetFn?.();
    });

    expect(getByTestId('mode').props.children).toBe('dark');
    expect(getByTestId('preset').props.children).toBe('oxy');
  });
});
