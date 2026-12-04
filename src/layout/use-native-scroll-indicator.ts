import { use } from 'react';
import { BloomThemeContext } from '../theme/BloomThemeProvider';
import type { ScrollAreaScrollbar } from './types';

const HIDDEN = {
  showsVerticalScrollIndicator: false,
  showsHorizontalScrollIndicator: false,
} as const;

/** Touch scroll surfaces have no visible bar by default. Explicit indicators use the OS. */
export function useNativeScrollIndicator(scrollbar?: ScrollAreaScrollbar) {
  if (scrollbar !== 'scroll' && scrollbar !== 'always') return HIDDEN;
  const isDark = use(BloomThemeContext)?.theme.isDark;
  return {
    indicatorStyle: isDark === undefined ? 'default' : isDark ? 'white' : 'black',
    persistentScrollbar: scrollbar === 'always',
    showsVerticalScrollIndicator: true,
    showsHorizontalScrollIndicator: true,
  } as const;
}
