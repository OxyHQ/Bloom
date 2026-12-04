import { useContext, useMemo, type ReactNode } from 'react';
import { View } from 'react-native';
import { SafeAreaConsumedContext, useContentSafeAreaInsets } from '../layout/safe-area-ownership';
import { HeaderBackdropInsetContext } from '../page-header/context';
import { useAiChatShell } from './context';

/** The header's touch targets clear the device while its Screen keeps painting underneath. */
export function AiChatHeaderInset({ children }: { children: ReactNode }) {
  return useAiChatShell()?.headerSafeArea ? <HeaderInset>{children}</HeaderInset> : <>{children}</>;
}

function HeaderInset({ children }: { children: ReactNode }) {
  const { top } = useContentSafeAreaInsets();
  const consumed = useContext(SafeAreaConsumedContext);
  const inside = useMemo(() => ({ ...consumed, top: consumed.top + top }), [consumed, top]);
  return (
    <View pointerEvents="box-none" style={{ paddingTop: top }}>
      <HeaderBackdropInsetContext.Provider value={top}>
        <SafeAreaConsumedContext.Provider value={inside}>
          {children}
        </SafeAreaConsumedContext.Provider>
      </HeaderBackdropInsetContext.Provider>
    </View>
  );
}
