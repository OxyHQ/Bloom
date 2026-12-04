/** Universal application state. Supply scrollAdapter explicitly to enable router restoration.
 * The outermost provider owns the window’s connection notice.
 */
import { ConnectionNoticeRoot } from '../connection-status/ConnectionNoticeRoot';
import { ServerStyleContext } from '../styles/context';
import type { ReactNode } from 'react';

import { BlurTargetProvider } from '../blur/blur-target';
import { BottomEdgeProvider } from '../layout/bottom-edge';
import { TopEdgeProvider } from '../layout/top-edge';
import { ImageResolverProvider, type ImageResolver } from '../image-resolver';
import { PlatformSurfaceProvider, usePlatformSurfaces } from '../platform-surface/context';
import { LocaleProvider } from '../locale/context';
import { BloomHapticsProvider } from '../hooks/use-haptics';
import { BloomPreferencesProvider } from '../preferences/context';
import { AgentAvatarProvider } from '../agent-avatar/AgentAvatarProvider';
import { TabBarMinimizeProvider } from '../tab-bar/context';
import { BloomThemeProvider, type BloomThemeProviderProps } from '../theme';
import { SystemStatusBar } from '../theme/SystemStatusBar';
import { ScrollRestorationProvider } from '../scroll/context';
import { ScreenHostContext } from '../screen/context';
import { ScrollEdgeContext, useScrollEdge } from '../screen/scroll-edge';
import { useEffect, useMemo } from 'react';
import type { ScrollRouterAdapter } from '../scroll/types';

// Stable inert adapter keeps root composition universal; routing is explicit.
const noRouterAdapter: ScrollRouterAdapter = {
  useScreenContentId: () => null,
  useScreenFocusEffect: (effect) => useEffect(effect, [effect]),
};
import type { BloomProviderProps } from './types';

export function BloomProvider({
  children,
  imageResolver,
  platform,
  haptics = true,
  scrollEdge,
  scrollAdapter = noRouterAdapter,
  back,
  locale,
  characterRuntimeUrl,
  avatarCatalog,
  ssrStyles,
  ...themeProps
}: BloomProviderProps) {
  // The root screen host: what a route's first Screen inherits when no panel
  // re-hosts it. Overlays and nested screens start from a fresh host.
  const host = useMemo(() => ({ active: true, back }), [back]);
  // The runtime that runs the application registers its platform's adapter
  // around it; the application's own provider, with no `platform` of its own,
  // keeps that one rather than hiding it.
  const surroundingPlatform = usePlatformSurfaces();
  const surroundingEdge = useScrollEdge();
  return (
    // `value` is passed unconditionally (null when unset) so toggling a resolver
    // never changes the tree shape and remounts everything below it.
    <ServerStyleContext.Provider value={ssrStyles}>
      <ImageResolverProvider value={imageResolver ?? null}>
        <PlatformSurfaceProvider value={platform ?? surroundingPlatform}>
          {/* The locale for everything below, the font-loading screen included. */}
          <LocaleProvider locale={locale}>
            <BloomThemeProvider {...themeProps}>
              {/* An explicit loading screen may hold a translated first paint.
              Without one, preserve visible content while strings load. During
              hydration the locale scope retains the server's published locale. */}
              <LocaleProvider locale={locale} fallback={themeProps.onFontsLoading}>
                <ScrollRestorationProvider adapter={scrollAdapter}>
                  {/* The viewer's preferences (haptics, media autoplay), kept in the
                      theme's storage and namespace and read by every component
                      that honours them. */}
                  <BloomPreferencesProvider
                    storage={themeProps.storage}
                    persistKey={themeProps.persistKey ?? themeProps.prepaintTheme?.persistKey}
                  >
                    <BloomHapticsProvider enabled={haptics}>
                      {/*
                  A PROVIDER, not an outlet, and the distinction is the one this
                  component's exclusion list encodes. Outlets stay out because a
                  second mount duplicates every surface they render; this renders NO
                  surface — a transparent container on Android and nothing at all
                  elsewhere — so a second mount duplicates nothing, and the nearest
                  one simply becomes the target for its subtree. Nor is its position
                  an app decision the way an outlet's is: it has no z-order and no
                  insets, and it must WRAP the content, which is exactly what this
                  provider already does with `children`.
                */}
                      <BlurTargetProvider>
                        {/*
                    The bottom edge's claim registry. Also a provider, not an outlet:
                    it renders nothing and holds only the set of surfaces currently
                    parked at the bottom edge, so a tab bar can publish its footprint
                    and a FAB or a toast stack can read it without either importing
                    the other.
                  */}
                        <BottomEdgeProvider>
                          {/*
                      And the top edge's, for the same reason one edge further up: a
                      floating `TopToolbar` overlays the content rather than sitting
                      above it, so the content has to be told how much of the edge is
                      gone. Two registries rather than one keyed by edge, because a
                      reader of either only ever wants one number and must not
                      re-render when the other moves.
                    */}
                          <TopEdgeProvider>
                            {/*
                        The native status bar's content follows the theme, and an
                        active dark Screen claims light content over it. One owner,
                        so no app renders its own status bar.
                      */}
                            <SystemStatusBar>
                              <TabBarMinimizeProvider>
                                {/*
                          A provider, not an outlet: it renders nothing, loads nothing and
                          draws nothing until a bot's character is asked for, so an avatar
                          anywhere below finds the runtime without every app mounting this.
                          Inner `AgentAvatarProvider`s still win for their own subtree.
                        */}
                                <AgentAvatarProvider
                                  runtimeUrl={characterRuntimeUrl}
                                  stillStorage={themeProps.storage}
                                  catalog={avatarCatalog}
                                >
                                  <ScreenHostContext.Provider value={host}>
                                    <ScrollEdgeContext.Provider
                                      value={scrollEdge ?? surroundingEdge}
                                    >
                                      <ConnectionNoticeRoot>{children}</ConnectionNoticeRoot>
                                    </ScrollEdgeContext.Provider>
                                  </ScreenHostContext.Provider>
                                </AgentAvatarProvider>
                              </TabBarMinimizeProvider>
                            </SystemStatusBar>
                          </TopEdgeProvider>
                        </BottomEdgeProvider>
                      </BlurTargetProvider>
                    </BloomHapticsProvider>
                  </BloomPreferencesProvider>
                </ScrollRestorationProvider>
              </LocaleProvider>
            </BloomThemeProvider>
          </LocaleProvider>
        </PlatformSurfaceProvider>
      </ImageResolverProvider>
    </ServerStyleContext.Provider>
  );
}

BloomProvider.displayName = 'BloomProvider';
