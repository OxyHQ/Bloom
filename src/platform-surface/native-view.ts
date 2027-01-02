import * as ReactNative from 'react-native';

declare global {
  var __oxy_so_bloom_native_views__: Map<string, unknown> | undefined;
}

/**
 * React Native registers a view name once per JS runtime. Fast Refresh replaces
 * module state without replacing that registry. Keep the raw host for the same
 * lifetime, so refreshes can still recreate their own animated wrappers.
 */
export function optionalNativeView<Props extends ReactNative.ViewProps>(
  name: string,
): ReactNative.HostComponent<Props> | null {
  if (ReactNative.Platform.OS === 'web') return null;
  const { UIManager } = ReactNative;
  try {
    if (!(UIManager?.hasViewManagerConfig?.(name) ?? UIManager?.getViewManagerConfig?.(name))) {
      return null;
    }
  } catch {
    // Older binaries can throw when probing an unknown manager.
    return null;
  }

  globalThis.__oxy_so_bloom_native_views__ ??= new Map<string, unknown>();
  const views = globalThis.__oxy_so_bloom_native_views__;
  if (!views.has(name)) {
    views.set(name, ReactNative.requireNativeComponent<Props>(name));
  }
  return views.get(name) as ReactNative.HostComponent<Props>;
}
