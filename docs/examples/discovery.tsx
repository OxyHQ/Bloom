import type { ReactNode } from 'react';
import { AppShell } from '@oxy.so/bloom/app-shell';
import { TopToolbar } from '@oxy.so/bloom/top-toolbar';
import { Screen, ScreenScrollView } from '@oxy.so/bloom/screen';

/** Supply domain filters/results; use a VirtualList owner for large result sets. */
export function Discovery({ filters, results }: { filters: ReactNode; results: ReactNode }) {
  return (
    <AppShell topToolbar={null} scroll="fixed" contentMaxWidth="none">
      <Screen topToolbar={<TopToolbar title="Discover" />}>
        <ScreenScrollView>
          {filters}
          {results}
        </ScreenScrollView>
      </Screen>
    </AppShell>
  );
}
