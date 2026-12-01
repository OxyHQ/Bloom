/**
 * @jest-environment jsdom
 */
// The DOM's Video against Bloom's on the web (`controls/video-view.tsx`, expo-video's web view):
// a bare inline `<video>`, its controls and fit, no source until its player decodes, and its
// poster beside it until it plays.
import {
  Video,
  VideoPlayback,
  VStack,
  m$contentFit,
  m$controls,
  m$nativeControls,
  m$poster,
  m$videoGravity,
} from '../index';

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
const CLIP = 'https://example.com/clip.webm';
const POSTER = 'https://example.com/poster.png';

describe("Video: Bloom's VideoView on the DOM", () => {
  test("expo-video's web view: inline, no picture in picture or fullscreen button, controls on", () => {
    const v = Video(CLIP) as HTMLVideoElement;
    expect(v.tagName).toBe('VIDEO');
    expect(v.hasAttribute('playsinline')).toBe(true);
    expect(v.getAttribute('controlslist')).toBe('nofullscreen');
    expect(v.hasAttribute('disablepictureinpicture')).toBe(true);
    expect(v.controls).toBe(true);
    // No player holds a decoder yet: no source, no sound or loop of its own.
    expect(v.hasAttribute('src')).toBe(false);
    expect(v.hasAttribute('loop')).toBe(false);
  });

  test('.controls(.hidden) and .nativeControls(false) hide the controls; the fit is object-fit', async () => {
    expect((m$controls(Video(CLIP), 'hidden') as HTMLVideoElement).controls).toBe(false);
    expect((m$nativeControls(Video(CLIP), false) as HTMLVideoElement).controls).toBe(false);
    const cover = m$contentFit(Video(CLIP), 'cover');
    const fit = m$videoGravity(Video(CLIP), 'fit');
    await flush();
    expect(cover.style.objectFit).toBe('cover');
    expect(fit.style.objectFit).toBe('contain');
  });

  test('its poster sits beside it, covering what it is placed in, until it plays', async () => {
    const v = m$poster(Video(CLIP), POSTER);
    const column = VStack(v);
    await flush();
    const poster = v.nextElementSibling as HTMLElement;
    expect(poster?.className).toBe('bl-img');
    expect(poster.style.position).toBe('absolute');
    expect(poster.style.inset).toBe('0px');
    expect(poster.dataset.fit).toBe('cover');
    expect(column.children.length).toBe(2);
  });

  test('VideoPlayback draws nothing of its own around what it holds', () => {
    const v = Video(CLIP);
    const e = VideoPlayback(v);
    expect(e.className).toBe('bl-group-contents');
    expect(e.firstElementChild).toBe(v);
  });
});
