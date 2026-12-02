import { alert } from '../surfaces';
import {
  __resetSurfacesForTests,
  getSnapshot,
  requestDismiss,
  resetSurfaces,
} from '../surfaces/surface-store';

function firstId() {
  const entry = getSnapshot()[0];
  if (!entry) throw new Error('Expected an alert');
  return entry.id;
}

afterEach(() => {
  resetSurfaces();
  __resetSurfacesForTests();
});

it('resolves once the alert closes, so an awaited alert waits for it', async () => {
  let closed = false;
  const shown = alert('Saved', 'Your changes are live.').then(() => {
    closed = true;
  });
  expect(getSnapshot()).toHaveLength(1);
  await Promise.resolve();
  expect(closed).toBe(false);
  requestDismiss(firstId());
  await shown;
  expect(closed).toBe(true);
});

it('resolves with nothing whichever way the alert closes', async () => {
  const shown = alert('Delete draft?', undefined, [{ text: 'Delete', style: 'destructive' }]);
  requestDismiss(firstId(), 'ignored');
  await expect(shown).resolves.toBeUndefined();
});
