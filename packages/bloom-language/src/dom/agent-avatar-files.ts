// The baked avatar files, one chunk each (`scripts/generate-agent-avatars.mjs`): a page that draws a
// character loads that character's file and no other.
export const AGENT_AVATAR_FILES: Readonly<Record<string, () => Promise<{ default: string }>>> = {
  'blue_beret/loops': () => import('./agent-avatars/blue_beret-loops.generated'),
  'blue_beret/still': () => import('./agent-avatars/blue_beret-still.generated'),
  'alfred/loops': () => import('./agent-avatars/alfred-loops.generated'),
  'alfred/still': () => import('./agent-avatars/alfred-still.generated'),
  'purple_heart/loops': () => import('./agent-avatars/purple_heart-loops.generated'),
  'purple_heart/still': () => import('./agent-avatars/purple_heart-still.generated'),
  'lime_frog/loops': () => import('./agent-avatars/lime_frog-loops.generated'),
  'lime_frog/still': () => import('./agent-avatars/lime_frog-still.generated'),
  'coral_monocle/loops': () => import('./agent-avatars/coral_monocle-loops.generated'),
  'coral_monocle/still': () => import('./agent-avatars/coral_monocle-still.generated'),
  'gus/loops': () => import('./agent-avatars/gus-loops.generated'),
  'gus/still': () => import('./agent-avatars/gus-still.generated'),
  'blue_spectacles/loops': () => import('./agent-avatars/blue_spectacles-loops.generated'),
  'blue_spectacles/still': () => import('./agent-avatars/blue_spectacles-still.generated'),
  'lime_headphones/loops': () => import('./agent-avatars/lime_headphones-loops.generated'),
  'lime_headphones/still': () => import('./agent-avatars/lime_headphones-still.generated'),
  'clippo/loops': () => import('./agent-avatars/clippo-loops.generated'),
  'clippo/still': () => import('./agent-avatars/clippo-still.generated'),
};
