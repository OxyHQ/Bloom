import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import type { AvatarCharacter, ResolvedAvatarCharacter } from '../character';
import { usePrepareAgentPortraits } from '../use-prepare-agent-portraits';

let mockForeground = true;
const mockFrames = new Map<string, object>();
const mockGeometry = jest.fn(() => Promise.resolve());
const mockProject = jest.fn(async (recipe: ResolvedAvatarCharacter) => {
  mockFrames.set(JSON.stringify(recipe), {});
});
jest.mock('../../hooks/use-app-state', () => ({ useAppForeground: () => mockForeground }));
jest.mock('../vector-compose', () => ({
  VECTOR_REST_CLIPS: ['idle'],
  loadVectorGeometry: () => mockGeometry(),
}));
jest.mock('../vector-portrait', () => ({
  peekVectorPortrait: (key: string) => mockFrames.get(key),
  loadResolvedVectorPortrait: (recipe: ResolvedAvatarCharacter) => mockProject(recipe),
}));

function Prepare({ recipes }: { recipes: AvatarCharacter[] }) {
  usePrepareAgentPortraits(recipes);
  return null;
}

const idle = globalThis.requestIdleCallback;
const cancelIdle = globalThis.cancelIdleCallback;
const jobs = new Map<number, IdleRequestCallback>();
let seq = 0;
let tree: ReactTestRenderer;
const recipes: AvatarCharacter[] = ['#ff0000', '#00ff00', '#0000ff', '#ffff00', '#ff00ff'].map(
  (bodyColor) => ({ preset: 'alfred', bodyColor }),
);

beforeEach(() => {
  mockForeground = true;
  mockFrames.clear();
  jest.clearAllMocks();
  globalThis.requestIdleCallback = (cb) => {
    jobs.set(++seq, cb);
    return seq;
  };
  globalThis.cancelIdleCallback = (id) => {
    if (id != null) jobs.delete(id);
  };
});

afterEach(() => {
  act(() => tree.unmount());
  jobs.clear();
  globalThis.requestIdleCallback = idle;
  globalThis.cancelIdleCallback = cancelIdle;
});

async function runIdle() {
  expect(jobs.size).toBe(1);
  const [id, run] = [...jobs][0]!;
  jobs.delete(id);
  await act(async () => run({ didTimeout: false, timeRemaining: () => 16 }));
}

it('uses separate idle turns for geometry and first frames and prepares only the first four rows', async () => {
  act(() => {
    tree = create(<Prepare recipes={recipes} />);
  });
  expect(mockGeometry).not.toHaveBeenCalled();
  await runIdle();
  expect(mockGeometry).toHaveBeenCalledTimes(1);
  expect(mockProject).not.toHaveBeenCalled();
  await runIdle();
  expect(mockProject).toHaveBeenCalledTimes(1);
  for (let i = 0; i < 6; i++) await runIdle();
  expect(jobs.size).toBe(0);
  expect(mockFrames.size).toBe(4);
  act(() => tree.update(<Prepare recipes={[]} />));
  act(() => tree.update(<Prepare recipes={[...recipes]} />));
  expect(jobs.size).toBe(0);
});

it('cancels a queued projection on background and a pending decode when the list changes', async () => {
  act(() => {
    tree = create(<Prepare recipes={recipes} />);
  });
  await runIdle();
  const stale = [...jobs.values()][0]!;
  mockForeground = false;
  act(() => tree.update(<Prepare recipes={recipes} />));
  expect(jobs.size).toBe(0);
  stale({ didTimeout: false, timeRemaining: () => 16 });
  expect(mockProject).not.toHaveBeenCalled();
  mockForeground = true;
  act(() => tree.update(<Prepare recipes={recipes} />));
  expect(jobs.size).toBe(1);
  act(() => tree.update(<Prepare recipes={[]} />));
  expect(jobs.size).toBe(0);
});
