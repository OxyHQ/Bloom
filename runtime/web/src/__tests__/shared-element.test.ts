/** @jest-environment jsdom */
// Shared elements (`shared-element.ts`, `morph.ts`): a view that is the same thing on two screens moves between them as the screen changes.
// The pair is named for the length of the change (the browser's View Transitions), the pressed view on the screen that leaves and its
// twin on the screen that comes; a video playing in it is the same element on both ends (never a new player, a reload, a seek or a
// poster), and the old picture is not drawn, so no frozen frame shows under the live one. Going back pairs the view the move came from.
// Without View Transitions the new view is moved from the old one's box (FLIP).

import { $r, $signal, mount, Observable, Video } from '../index';
import { morph } from '../morph';
import { root } from '../reactive';
import { fittedFrame, registerSharedElement, sharedFrame } from '../shared-element';
import { setVideoDecoders, videoAttach, videoPlay } from '../video';
import { resetAudioSession } from '../audio-session';

type Doc = Document & { startViewTransition?: (update: () => Promise<void>) => unknown };

class Model extends Observable {
  isMuted = false;
  loops = false;
  currentTime = 0;
  duration = 0;
  isPlaying = false;
  constructor(readonly url: string) {
    super();
  }
}

/** jsdom lays nothing out: each box says where it is. */
function placed(view: HTMLElement, x: number, y: number, width: number, height: number): void {
  view.getBoundingClientRect = () =>
    ({
      x,
      y,
      left: x,
      top: y,
      width,
      height,
      right: x + width,
      bottom: y + height,
      toJSON: () => ({}),
    }) as DOMRect;
}

/** A shared view of `id`, drawn in `screen` at its box. */
function shared(
  screen: HTMLElement,
  id: string,
  box: [number, number, number, number],
): HTMLElement {
  const view = document.createElement('div');
  screen.appendChild(view);
  placed(view, ...box);
  root(() => registerSharedElement(view, id));
  return view;
}

/** Runs `change` as a press on `target` does (the event being handled is the press). */
function pressing(target: Element, change: () => void): void {
  target.addEventListener('click', change, { once: true });
  target.dispatchEvent(new MouseEvent('click', { bubbles: true }));
}

/** The browser's View Transitions, held: what was named as it took each picture, and the end of the change. */
function viewTransitions() {
  const names = () =>
    [...document.querySelectorAll<HTMLElement>('*')]
      .filter((e) => e.style.viewTransitionName.startsWith('bl-shared'))
      .map((e) => [e.dataset.at, e.style.viewTransitionName]);
  const seen: { before: (string | undefined)[][]; after: (string | undefined)[][]; style: string } =
    {
      before: [],
      after: [],
      style: '',
    };
  let finish!: () => void;
  (document as Doc).startViewTransition = (update) => {
    seen.before = names();
    const done = update().then(() => {
      seen.after = names();
      seen.style = document.querySelector('style[data-bl-shared-style]')?.textContent ?? '';
    });
    return {
      updateCallbackDone: done,
      ready: done,
      finished: new Promise<void>((resolve) => {
        finish = () => done.then(resolve);
      }),
    };
  };
  return { seen, finish: () => finish() };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  resetAudioSession({ muted: false });
  setVideoDecoders(1);
  const proto = window.HTMLMediaElement.prototype as unknown as Record<string, unknown>;
  proto.play = function (this: HTMLVideoElement) {
    this.dispatchEvent(new Event('play'));
    return Promise.resolve();
  };
  proto.pause = function (this: HTMLVideoElement) {
    this.dispatchEvent(new Event('pause'));
  };
  proto.load = jest.fn();
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 400 });
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: 800 });
});

afterEach(() => {
  delete (document as Doc).startViewTransition;
  document.body.innerHTML = '';
  document.head.innerHTML = '';
});

test('the pressed view and its twin on the screen that comes are named for the change, one pair, and let go after it', async () => {
  const feed = document.createElement('section');
  const page = document.createElement('section');
  page.hidden = true;
  document.body.append(feed, page);
  const quoted = shared(feed, 'video-a', [16, 100, 200, 120]);
  quoted.dataset.at = 'feed-quoted';
  const pressedOne = shared(feed, 'video-a', [16, 300, 368, 460]);
  pressedOne.dataset.at = 'feed';
  const other = shared(feed, 'video-b', [16, 500, 368, 200]);
  other.dataset.at = 'feed-b';
  const target = shared(page, 'video-a', [0, 0, 400, 800]);
  target.dataset.at = 'page';
  const { seen, finish } = viewTransitions();
  pressing(pressedOne, () =>
    morph(() => {
      feed.hidden = true;
      page.hidden = false;
    }),
  );
  finish();
  await settle();
  // Before: only the view pressed (not its quoted twin, not another video nothing pressed). After: its twin on the page, alone.
  expect(seen.before).toEqual([['feed', 'bl-shared-video-a']]);
  expect(seen.after).toEqual([['page', 'bl-shared-video-a']]);
  // Its group is clipped to a corner and both pictures cover it as it changes shape.
  expect(seen.style).toContain('::view-transition-group(bl-shared-video-a) { overflow: clip;');
  expect(seen.style).toContain('object-fit: cover');
  // Let go once the change ends: no name, no rules.
  expect(document.querySelectorAll('[style*="view-transition-name"]').length).toBe(0);
  expect(document.querySelector('style[data-bl-shared-style]')).toBeNull();
});

test('going back pairs the view the move came from, with no press', async () => {
  const feed = document.createElement('section');
  const page = document.createElement('section');
  page.hidden = true;
  document.body.append(feed, page);
  shared(feed, 'video-q', [16, 100, 200, 120]).dataset.at = 'feed-quoted';
  const origin = shared(feed, 'video-q', [16, 300, 368, 460]);
  origin.dataset.at = 'feed';
  shared(page, 'video-q', [0, 0, 400, 225]).dataset.at = 'page';
  let vt = viewTransitions();
  pressing(origin, () =>
    morph(() => {
      feed.hidden = true;
      page.hidden = false;
    }),
  );
  vt.finish();
  await settle();
  vt = viewTransitions();
  morph(() => {
    page.hidden = true;
    feed.hidden = false;
  });
  vt.finish();
  await settle();
  expect(vt.seen.before).toEqual([['page', 'bl-shared-video-q']]);
  // The view pressed to come, not its quoted twin higher in the feed.
  expect(vt.seen.after).toEqual([['feed', 'bl-shared-video-q']]);
});

test('a view with no twin on the screen that comes goes with its screen, at once', async () => {
  const feed = document.createElement('section');
  const other = document.createElement('section');
  other.hidden = true;
  document.body.append(feed, other);
  const alone = shared(feed, 'video-z', [16, 300, 368, 460]);
  alone.dataset.at = 'feed';
  // The screen has left but the dock has yet to take the element. The transition must honour the same exception as cover().
  const kept = document.createElement('video');
  kept.setAttribute('data-bl-kept', '');
  Object.defineProperty(kept, 'paused', { get: () => false });
  kept.pause = jest.fn();
  alone.append(kept);
  const { seen, finish } = viewTransitions();
  pressing(alone, () =>
    morph(() => {
      feed.hidden = true;
      other.hidden = false;
    }),
  );
  finish();
  // It waits for a twin as long as a screen still being drawn may take, then plays without one.
  await new Promise((resolve) => setTimeout(resolve, 400));
  expect(kept.pause).not.toHaveBeenCalled();
  expect(seen.after).toEqual([]);
  expect(seen.style).toContain(
    '::view-transition-old(bl-shared-video-z) { animation: none; opacity: 0; }',
  );
});

test('a twin drawn a few frames after the change (its screen still arriving) is waited for and paired', async () => {
  const feed = document.createElement('section');
  const page = document.createElement('section');
  page.hidden = true;
  document.body.append(feed, page);
  const from = shared(feed, 'video-late', [16, 300, 368, 460]);
  from.dataset.at = 'feed';
  const { seen, finish } = viewTransitions();
  pressing(from, () =>
    morph(() => {
      feed.hidden = true;
      page.hidden = false;
      setTimeout(() => {
        shared(page, 'video-late', [0, 0, 400, 800]).dataset.at = 'page';
      }, 40);
    }),
  );
  finish();
  await new Promise((resolve) => setTimeout(resolve, 200));
  expect(seen.after).toEqual([['page', 'bl-shared-video-late']]);
});

test('a video moved from the feed to its page is one player: the same element, playing on, no reload, no seek, no poster', async () => {
  const model = new Model('https://x/clip.mp4');
  videoAttach(model);
  const feed = document.createElement('section');
  const page = document.createElement('section');
  page.hidden = true;
  document.body.append(feed, page);
  // The feed's video: a shared view holding `Video(player:)` with a poster.
  const feedBox = document.createElement('div');
  feed.appendChild(feedBox);
  placed(feedBox, 16, 300, 368, 460);
  const stopFeed = mount(() => {
    registerSharedElement(feedBox, 'video-clip');
    return Video(model, 'https://x/poster.jpg');
  }, feedBox);
  videoPlay(model);
  await Promise.resolve();
  const element = feedBox.querySelector<HTMLVideoElement>('.bl-video-el');
  expect(element).not.toBeNull();
  // Its first frame is on screen (jsdom paints nothing: said by hand), and it has played to 3.2 s.
  Object.defineProperty(element as HTMLVideoElement, 'readyState', {
    configurable: true,
    get: () => 4,
  });
  element?.dispatchEvent(new Event('playing'));
  model.$set('currentTime', 3.2);
  const src = element?.getAttribute('src');
  const make = jest.spyOn(document, 'createElement');
  const loads = (window.HTMLMediaElement.prototype.load as jest.Mock).mock.calls.length;
  const { seen, finish } = viewTransitions();
  const pageBox = document.createElement('div');
  page.appendChild(pageBox);
  placed(pageBox, 0, 0, 400, 800);
  let stopPage = () => {};
  const [open] = $signal(true);
  pressing(feedBox, () =>
    morph(() => {
      feed.hidden = true;
      page.hidden = false;
      stopPage = mount(() => {
        registerSharedElement(pageBox, 'video-clip');
        return $r(() => (open() ? Video(model, 'https://x/poster.jpg') : null));
      }, pageBox);
    }),
  );
  finish();
  await settle();
  // The page holds the very element the feed played: moved, never made again; its source, its position and its playing kept.
  expect(pageBox.querySelector('.bl-video-el')).toBe(element);
  expect(make.mock.calls.filter(([tag]) => tag === 'video')).toHaveLength(0);
  expect(element?.getAttribute('src')).toBe(src);
  expect((window.HTMLMediaElement.prototype.load as jest.Mock).mock.calls.length).toBe(loads);
  expect(model.currentTime).toBe(3.2);
  expect(model.isPlaying).toBe(true);
  // Its frame is on screen from the first: the page's poster is hidden.
  expect(pageBox.querySelector<HTMLImageElement>('.bl-video-poster')?.hidden).toBe(true);
  // The browser draws only the live picture: the old one (a frozen frame) is not drawn, the new one opaque from the first frame.
  expect(seen.after).toEqual([[undefined, 'bl-shared-video-clip']]);
  expect(seen.style).toContain(
    '::view-transition-new(bl-shared-video-clip) { animation: none; opacity: 1;',
  );
  expect(seen.style).toContain(
    '::view-transition-old(bl-shared-video-clip) { animation: none; opacity: 0;',
  );
  // Back: the page goes and the feed takes the same element back, still playing, from where it is.
  model.$set('currentTime', 5.0);
  const back = viewTransitions();
  morph(() => {
    stopPage();
    page.hidden = true;
    feed.hidden = false;
  });
  back.finish();
  await settle();
  expect(feedBox.querySelector('.bl-video-el')).toBe(element);
  expect(model.currentTime).toBe(5.0);
  expect(model.isPlaying).toBe(true);
  expect(make.mock.calls.filter(([tag]) => tag === 'video')).toHaveLength(0);
  make.mockRestore();
  stopFeed();
});

test('without View Transitions the new view is moved from the old one’s box (FLIP); with reduced motion it is not', async () => {
  const feed = document.createElement('section');
  const page = document.createElement('section');
  page.hidden = true;
  document.body.append(feed, page);
  const from = shared(feed, 'pic', [100, 400, 100, 100]);
  const to = shared(page, 'pic', [0, 0, 400, 400]);
  const animate = jest.fn();
  (to as unknown as { animate: typeof animate }).animate = animate;
  pressing(from, () =>
    morph(() => {
      feed.hidden = true;
      page.hidden = false;
    }),
  );
  await settle();
  expect(animate).toHaveBeenCalledTimes(1);
  const [frames] = animate.mock.calls[0] as [Keyframe[]];
  // Covering the 100 box from its middle (150, 450): a quarter of its size, its corner there, then where it is.
  expect(frames[0]?.transform).toBe('translate(100px, 400px) scale(0.25)');
  expect(frames.at(-1)?.transform).toBe('none');

  page.hidden = true;
  feed.hidden = false;
  animate.mockClear();
  window.matchMedia = ((query: string) => ({ matches: query.includes('reduce') })) as never;
  pressing(from, () =>
    morph(() => {
      feed.hidden = true;
      page.hidden = false;
    }),
  );
  await settle();
  expect(animate).not.toHaveBeenCalled();
  delete (window as { matchMedia?: unknown }).matchMedia;
});

describe('a shared video changes its fit on the move’s curve (`sharedFrame`)', () => {
  // A 9:16 video whole in a post's card (contain) opening into a reel that fills a 395 by 779 window (cover).
  const natural = { width: 900, height: 1600 };
  const card = { x: 11, y: 272, width: 236, height: 420 };
  const reel = { x: 0, y: 0, width: 395, height: 779 };
  const inCard = fittedFrame(card, natural, 'contain');
  const inReel = fittedFrame(reel, natural, 'cover');
  /** Where the reel's video frame lands on screen at a frame of the move. */
  const landed = (t: number) => {
    const f = sharedFrame(card, reel, inCard, inReel, 15, 0, t);
    return {
      x: f.left + (inReel.x - reel.x) * f.scale,
      y: f.top + (inReel.y - reel.y) * f.scale,
      width: inReel.width * f.scale,
      height: inReel.height * f.scale,
      clip: f.clip,
      radius: f.radius,
    };
  };
  const near = (a: number, b: number) => expect(Math.abs(a - b)).toBeLessThan(0.01);

  test('fittedFrame: contain whole inside, cover past the edges, centred', () => {
    near(inCard.width, 236);
    near(inCard.height, 236 * (16 / 9));
    near(inReel.height, 779);
    near(inReel.x, (395 - 779 * (9 / 16)) / 2);
  });

  test('its first frame is the card’s own picture: the frame where the card drew it, clipped to the card at its corner', () => {
    const at = landed(0);
    near(at.x, inCard.x);
    near(at.y, inCard.y);
    near(at.width, inCard.width);
    near(at.height, inCard.height);
    expect(at.clip).toEqual(card);
    expect(at.radius).toBe(15);
  });

  test('halfway the frame is halfway from contain to cover, never a jump; at the end it is the reel’s', () => {
    const mid = landed(0.5);
    near(mid.width, (inCard.width + inReel.width) / 2);
    near(mid.x, (inCard.x + inReel.x) / 2);
    const end = sharedFrame(card, reel, inCard, inReel, 15, 0, 1);
    expect(end).toEqual({ left: 0, top: 0, scale: 1, clip: reel, radius: 0 });
  });

  test('its size grows on one curve: every step a little more, none a leap', () => {
    let before = landed(0).width;
    for (let k = 1; k <= 20; k++) {
      const now = landed(k / 20).width;
      expect(now).toBeGreaterThan(before);
      expect(now - before).toBeLessThan((inReel.width - inCard.width) / 10);
      before = now;
    }
  });
});
