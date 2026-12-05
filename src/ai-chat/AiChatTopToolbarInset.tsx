import { useContext, useMemo, type ReactNode } from 'react';
import { View } from 'react-native';
import { SafeAreaConsumedContext, useContentSafeAreaInsets } from '../layout/safe-area-ownership';
import { TopToolbarBackdropInsetContext } from '../top-toolbar/context';
import { useAiChatShell } from './context';

/** The top toolbar's touch targets clear the device while its Screen keeps painting underneath. */
export function AiChatTopToolbarInset({ children }: { children: ReactNode }) {
  return useAiChatShell()?.topToolbarSafeArea ? (
    <TopToolbarInset>{children}</TopToolbarInset>
  ) : (
    <>{children}</>
  );
}

function TopToolbarInset({ children }: { children: ReactNode }) {
  const { top } = useContentSafeAreaInsets();
  const consumed = useContext(SafeAreaConsumedContext);
  const inside = useMemo(() => ({ ...consumed, top: consumed.top + top }), [consumed, top]);
  return (
    <View pointerEvents="box-none" style={{ paddingTop: top }}>
      <TopToolbarBackdropInsetContext.Provider value={top}>
        <SafeAreaConsumedContext.Provider value={inside}>
          {children}
        </SafeAreaConsumedContext.Provider>
      </TopToolbarBackdropInsetContext.Provider>
    </View>
  );
}
