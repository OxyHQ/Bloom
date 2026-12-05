import { provideVideoPlayers, type PooledPlayer } from '../controls/video-pool';
import { Video } from '../controls/video-view';
import { toElement } from '../render';
import { mount, quietRenderer } from './support/mount';

/**
 * expo-video on the web: a player plays the `<video>` elements its views have mounted, so a
 * `play()` before any view mounted one plays nothing. The stand-in view mounts its player's
 * element in an effect, as expo-video's web `VideoView` does.
 */
// `mock` prefix: jest's hoisted factory may read it.
const mockMounted = new Set<PooledPlayer>();

// Both resolve to the controls stand-in (jest's moduleNameMapper), so one mock gives both.
jest.mock('@oxy.so/bloom/video-view', () => ({
  ...jest.requireActual('./support/bloom-controls'),
  useVideoPlayback: () => ({ shouldPlay: true }),
  VideoView: function VideoView({ player }: { player: PooledPlayer | null }) {
    const { createElement: h, useEffect: effect } = jest.requireActual('react');
    effect(() => {
      if (!player) return;
      mockMounted.add(player);
      return () => {
        mockMounted.delete(player);
      };
    }, [player]);
    return h('VideoView', { player });
  },
}));

quietRenderer();

function webPlayer(): PooledPlayer & { plays: number } {
  const player = {
    playing: false,
    muted: false,
    loop: false,
    currentTime: 0,
    duration: 10,
    timeUpdateEventInterval: 0,
    plays: 0,
    play() {
      player.plays += 1;
      // Only an element a view mounted plays.
      if (mockMounted.has(player)) player.playing = true;
    },
    pause() {
      player.playing = false;
    },
    release() {},
    addListener: () => ({ remove() {} }),
  };
  return player;
}

describe('Video(url:).autoplay() on the web', () => {
  afterEach(() => provideVideoPlayers(undefined));

  it('plays once its view has mounted the player, not only before', () => {
    const made: ReturnType<typeof webPlayer>[] = [];
    provideVideoPlayers(() => {
      const player = webPlayer();
      made.push(player);
      return player;
    });
    mount(toElement(Video('https://example.com/clip.mp4').autoplay()));
    expect(made).toHaveLength(1);
    const [player] = made as [ReturnType<typeof webPlayer>];
    expect(mockMounted.has(player)).toBe(true);
    // The first `play()` ran before the view drew the player; the second, after it had.
    expect(player.plays).toBeGreaterThanOrEqual(2);
    expect(player.playing).toBe(true);
  });

  it('does not play a video that was not asked to', () => {
    const made: ReturnType<typeof webPlayer>[] = [];
    provideVideoPlayers(() => {
      const player = webPlayer();
      made.push(player);
      return player;
    });
    // No `.autoplay()`: no player is made (no decoder taken), nothing plays.
    mount(toElement(Video('https://example.com/still.mp4')));
    expect(made.every((p) => p.plays === 0)).toBe(true);
  });
});
