import { useContext, useEffect } from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { Text } from 'react-native';

import { BloomProvider } from '../provider';
import {
  ConnectionStatusToasts,
  provideNetInfo,
  useConnectionNoticeHeight,
} from '../connection-status';
import type { NetInfoStateLike } from '../connection-status/netinfo';
import { toast } from '../toast';

function Route({ mounted }: { mounted: () => void }) {
  useEffect(() => {
    mounted();
  }, [mounted]);
  const top = useContext(SafeAreaInsetsContext)?.top;
  const height = useConnectionNoticeHeight();
  return <Text>{`${top}/${height}`}</Text>;
}

it('owns one safe-area notice and preserves the route through a loss, recovery and another loss', () => {
  jest.useFakeTimers();
  let send: ((state: NetInfoStateLike) => void) | undefined;
  const listen = jest.fn((cb: (state: NetInfoStateLike) => void) => {
    send = cb;
    return jest.fn();
  });
  provideNetInfo({ addEventListener: listen });
  const mounted = jest.fn();
  const duplicate = jest.spyOn(toast, 'error');
  const tree = render(
    <SafeAreaInsetsContext.Provider value={{ top: 48, left: 0, right: 0, bottom: 14 }}>
      <BloomProvider fonts={false}>
        <BloomProvider fonts={false}>
          <ConnectionStatusToasts />
          <Route mounted={mounted} />
        </BloomProvider>
      </BloomProvider>
    </SafeAreaInsetsContext.Provider>,
  );
  const update = (online: boolean) =>
    act(() =>
      send?.({ type: online ? 'wifi' : 'none', isConnected: online, isInternetReachable: online }),
    );
  try {
    expect(tree.getByText('48/0')).toBeTruthy();
    expect(tree.queryByText('Back online')).toBeNull();
    update(false);
    const notice = tree.getByText('No internet connection');
    fireEvent(notice, 'layout', { nativeEvent: { layout: { height: 71 } } });
    expect(tree.getByText('0/71')).toBeTruthy();
    update(true);
    expect(tree.getByText('Back online')).toBeTruthy();
    update(false);
    act(() => jest.advanceTimersByTime(2600));
    expect(tree.getByText('No internet connection')).toBeTruthy();
    update(true);
    act(() => jest.advanceTimersByTime(2500));
    expect(tree.getByText('48/0')).toBeTruthy();
    expect(mounted).toHaveBeenCalledTimes(1);
    expect(listen).toHaveBeenCalledTimes(1);
    expect(duplicate).not.toHaveBeenCalled();
  } finally {
    tree.unmount();
    provideNetInfo(null);
    duplicate.mockRestore();
    jest.useRealTimers();
  }
});
