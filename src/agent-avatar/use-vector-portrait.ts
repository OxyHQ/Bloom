import { useEffect, useMemo, useRef, useState } from 'react';
import type { ResolvedAvatarCharacter } from './character';
import { useVectorAssetLoader } from './default-catalog';
import { loadResolvedVectorPortrait, peekVectorPortrait } from './vector-portrait';
import type { VectorAssetLoader, VectorFrame } from './vector-types';

export function useVectorPortrait(
  character: ResolvedAvatarCharacter,
  loader?: VectorAssetLoader,
  enabled = true,
) {
  const key = useMemo(() => JSON.stringify(character), [character]);
  const [loaded, setLoaded] = useState<{
    key: string;
    catalog: VectorAssetLoader;
    frame: VectorFrame;
  }>();
  const catalog = useVectorAssetLoader(loader);
  const latest = useRef(character);
  latest.current = character;
  const cached = enabled ? peekVectorPortrait(key, catalog) : undefined;
  useEffect(() => {
    if (cached || !enabled) return;
    let active = true;
    void loadResolvedVectorPortrait(latest.current, catalog)
      .then((frame) => {
        if (active) setLoaded({ key, catalog, frame });
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [key, cached, catalog, enabled]);
  if (!enabled) return undefined;
  return cached ?? (loaded?.key === key && loaded.catalog === catalog ? loaded.frame : undefined);
}
