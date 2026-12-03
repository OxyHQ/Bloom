import { useEffect, useMemo } from 'react';
import { useAppForeground } from '../hooks/use-app-state';
import { tryResolveAvatarCharacter, type AvatarCharacter } from './character';
import { useVectorAssetLoader } from './default-catalog';
import { loadVectorGeometry, VECTOR_REST_CLIPS } from './vector-compose';
import { loadResolvedVectorPortrait, peekVectorPortrait } from './vector-portrait';

/** Prepare the next few visible characters without mounting a view or running their animation. */
export function usePrepareAgentPortraits(characters: readonly AvatarCharacter[]): void {
  const foreground = useAppForeground();
  const catalog = useVectorAssetLoader();
  const batch = useMemo(() => JSON.stringify(characters.slice(0, 4)), [characters]);
  useEffect(() => {
    if (!foreground || batch === '[]') return;
    const recipes = JSON.parse(batch) as AvatarCharacter[];
    let cancelled = false;
    let idle: number | undefined;
    const schedule = (work: () => void) => {
      // Speculative work waits for a real idle opportunity. A visible avatar always loads directly.
      if (!cancelled && typeof requestIdleCallback === 'function') {
        idle = requestIdleCallback(() => {
          if (!cancelled) work();
        });
      }
    };
    const next = () => {
      if (cancelled) return;
      const recipe = recipes.shift();
      if (!recipe) return;
      const resolved = tryResolveAvatarCharacter(recipe);
      if (!resolved || peekVectorPortrait(JSON.stringify(resolved), catalog)) {
        next();
        return;
      }
      // Decoding the geometry and projecting its first frame each get their own idle turn.
      schedule(() => {
        void loadVectorGeometry(resolved, catalog, VECTOR_REST_CLIPS).then(
          () =>
            schedule(() => {
              void loadResolvedVectorPortrait(resolved, catalog).then(next, next);
            }),
          next,
        );
      });
    };
    next();
    return () => {
      cancelled = true;
      if (idle !== undefined) cancelIdleCallback(idle);
    };
  }, [batch, catalog, foreground]);
}
