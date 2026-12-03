// i18next's `t()` as the standard library's localized strings, where TS wrote it inside a
// template literal (`${t('k')} ${name}`: an interpolation's `String(localized:)`) and where a
// hook listed `t` among its dependencies (no longer a value, so the list drops it).
import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { Text, VStack, view } from '@oxy.so/bloom-language';

export function useRemoveLabel(count: number): (name: string) => string {
  const { t } = useTranslation();
  return useCallback((name: string) => `${t('common.remove')} ${name} (${count})`, [t, count]);
}

export const RemoveRow = view(function RemoveRow({ name }: { name: string }) {
  const { t } = useTranslation();
  return VStack(Text(`${t('common.remove')} ${name}`), Text(t('common.cancel')));
});
