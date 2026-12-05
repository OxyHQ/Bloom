/**
 * @jest-environment jsdom
 *
 * `Permissions`, `PhotoPicker` and `CameraPreview` on the web (`stdlib/Bloom/permission-prompts.ts`, `photo-picker.ts`,
 * `camera-surface.ts`): the browser's own APIs, replaced here by what each answers (jsdom has none of them): a permission's
 * answer and a request's prompt, the picker's file input, and a camera that starts, is refused, is absent, is stopped when its
 * view goes away and takes a photo.
 */
const cleanups: (() => void)[] = [];
jest.mock(
  '@oxy.so/bloom-language/dom',
  () => ({
    $effect: (fn: () => (() => void) | undefined) => {
      const stop = fn();
      if (stop) cleanups.push(stop);
    },
  }),
  { virtual: true },
);

import {
  cameraCapture,
  cameraRelease,
  cameraSession,
  cameraSurface,
} from '../stdlib/Bloom/camera-surface';
import {
  permissionOpenSettings,
  permissionRequest,
  permissionStatus,
} from '../stdlib/Bloom/permission-prompts';
import { mediaPick } from '../stdlib/Bloom/photo-picker';

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

function setNavigator(value: unknown) {
  Object.defineProperty(globalThis, 'navigator', { value, configurable: true });
}

describe('Permissions', () => {
  it("opens no settings on the web: a page cannot open a browser's site settings", async () => {
    await expect(permissionOpenSettings()).resolves.toBeUndefined();
  });

  it('answers what the browser says without asking, a denial being a block', async () => {
    const states: Record<string, string> = {
      camera: 'prompt',
      microphone: 'granted',
      geolocation: 'denied',
    };
    setNavigator({
      permissions: { query: async ({ name }: { name: string }) => ({ state: states[name] }) },
    });
    expect(await permissionStatus('camera')).toBe('undetermined');
    expect(await permissionStatus('microphone')).toBe('granted');
    expect(await permissionStatus('location')).toBe('blocked');
    expect(await permissionStatus('photos')).toBe('granted');
    expect(await permissionStatus('contacts')).toBe('denied');
  });

  it('shows the camera prompt and gives what the person chose', async () => {
    const stopped = jest.fn();
    const getUserMedia = jest
      .fn()
      .mockResolvedValueOnce({ getTracks: () => [{ stop: stopped }] })
      .mockRejectedValueOnce(Object.assign(new Error('no'), { name: 'NotAllowedError' }));
    setNavigator({
      permissions: { query: async () => ({ state: 'prompt' }) },
      mediaDevices: { getUserMedia },
    });
    expect(await permissionRequest('camera')).toBe('granted');
    expect(stopped).toHaveBeenCalledTimes(1);
    expect(await permissionRequest('camera')).toBe('denied');
  });

  it('does not ask again a permission that is granted or blocked', async () => {
    const getUserMedia = jest.fn();
    setNavigator({
      permissions: { query: async () => ({ state: 'denied' }) },
      mediaDevices: { getUserMedia },
    });
    expect(await permissionRequest('camera')).toBe('blocked');
    setNavigator({
      permissions: { query: async () => ({ state: 'granted' }) },
      mediaDevices: { getUserMedia },
    });
    expect(await permissionRequest('camera')).toBe('granted');
    expect(getUserMedia).not.toHaveBeenCalled();
  });

  it('asks for notifications with the notification API', async () => {
    setNavigator({ permissions: { query: async () => ({ state: 'prompt' }) } });
    (globalThis as { Notification?: unknown }).Notification = {
      permission: 'default',
      requestPermission: async () => 'granted',
    };
    expect(await permissionRequest('notifications')).toBe('granted');
    delete (globalThis as { Notification?: unknown }).Notification;
  });

  it('has nobody to ask on Node', async () => {
    setNavigator(undefined);
    expect(await permissionStatus('camera')).toBe('undetermined');
    expect(await permissionRequest('camera')).toBe('denied');
  });
});

describe('PhotoPicker', () => {
  it('gives four strings per picked photo, up to its limit, and none when the dialog is cancelled', async () => {
    let made = 0;
    URL.createObjectURL = () => `blob:photo-${made++}`;
    const pick = (files: File[] | 'cancel', limit: number) => {
      const done = mediaPick(limit);
      const input = document.querySelector('input[type="file"]') as HTMLInputElement;
      expect(input.accept).toBe('image/*,video/*');
      expect(input.multiple).toBe(limit > 1);
      if (files === 'cancel') input.dispatchEvent(new Event('cancel'));
      else {
        Object.defineProperty(input, 'files', { value: files });
        input.dispatchEvent(new Event('change'));
      }
      return done;
    };
    const a = new File(['aaa'], 'a.jpg', { type: 'image/jpeg' });
    const b = new File(['bb'], 'b.png', { type: 'image/png' });
    expect(await pick([a, b], 2)).toEqual([
      'blob:photo-0',
      'a.jpg',
      '3',
      'image/jpeg',
      'blob:photo-1',
      'b.png',
      '2',
      'image/png',
    ]);
    expect(await pick([a, b], 1)).toEqual(['blob:photo-2', 'a.jpg', '3', 'image/jpeg']);
    expect(await pick('cancel', 1)).toEqual([]);
    expect(document.querySelector('input[type="file"]')).toBeNull();
  });
});

describe('CameraPreview', () => {
  const states: string[] = [];
  const track = () => ({
    stop: jest.fn(),
    getCapabilities: () => ({ torch: true, zoom: { min: 1, max: 4 } }),
    applyConstraints: jest.fn(async () => {}),
  });

  beforeEach(() => {
    states.length = 0;
    cleanups.length = 0;
    HTMLMediaElement.prototype.play = jest.fn(async () => {}) as never;
  });

  it('says it is unavailable with no camera API', async () => {
    setNavigator({});
    cameraSurface(cameraSession(), 'back', 'off', false, 1, (s) => states.push(s));
    await flush();
    expect(states).toEqual(['unavailable']);
  });

  it('starts the facing camera, applies the torch and the zoom, and stops its tracks when its view goes', async () => {
    const t = track();
    const getUserMedia = jest.fn(async () => ({ getTracks: () => [t], getVideoTracks: () => [t] }));
    setNavigator({ mediaDevices: { getUserMedia } });
    const session = cameraSession();
    const box = cameraSurface(session, 'front', 'off', true, 9, (s) =>
      states.push(s),
    ) as HTMLElement;
    await flush();
    await flush();
    expect(getUserMedia).toHaveBeenCalledWith({ video: { facingMode: 'user' }, audio: false });
    expect(states).toEqual(['ready']);
    expect(box.querySelector('video')?.className).toContain('bl-camera-mirrored');
    // Zoom is held to the device's range; the torch is on.
    expect(t.applyConstraints).toHaveBeenCalledWith({ advanced: [{ torch: true }, { zoom: 4 }] });
    for (const stop of cleanups) stop();
    expect(t.stop).toHaveBeenCalled();
  });

  it('says it needs the permission when the person refuses', async () => {
    setNavigator({
      mediaDevices: {
        getUserMedia: async () =>
          Promise.reject(Object.assign(new Error('no'), { name: 'NotAllowedError' })),
      },
    });
    cameraSurface(cameraSession(), 'back', 'off', false, 1, (s) => states.push(s));
    await flush();
    await flush();
    expect(states).toEqual(['needsPermission']);
  });

  it('takes a photo from the frame the video shows, with a small thumbnail, and none before it runs', async () => {
    const t = track();
    setNavigator({
      mediaDevices: {
        getUserMedia: async () => ({ getTracks: () => [t], getVideoTracks: () => [t] }),
      },
    });
    let made = 0;
    URL.createObjectURL = () => `blob:camera-${made++}`;
    const drawn: number[][] = [];
    HTMLCanvasElement.prototype.getContext = (() => ({
      drawImage: (_: unknown, ...a: number[]) => drawn.push(a),
    })) as never;
    HTMLCanvasElement.prototype.toBlob = function (
      this: HTMLCanvasElement,
      callback: BlobCallback,
    ) {
      callback(new Blob([new Uint8Array(this.width)], { type: 'image/jpeg' }));
    } as never;
    const session = cameraSession();
    expect(await cameraCapture(session)).toEqual([]);
    const box = cameraSurface(session, 'back', 'off', false, 1, () => {}) as HTMLElement;
    await flush();
    await flush();
    const video = box.querySelector('video') as HTMLVideoElement;
    Object.defineProperty(video, 'videoWidth', { value: 640 });
    Object.defineProperty(video, 'videoHeight', { value: 480 });
    const [url, name, size, mime, thumbnail] = await cameraCapture(session);
    expect(url).toBe('blob:camera-0');
    expect(name).toMatch(/^IMG_\d{14}\.jpg$/);
    expect(size).toBe('640');
    expect(mime).toBe('image/jpeg');
    expect(thumbnail).toBe('blob:camera-1');
    // The thumbnail is drawn 256 across at most, its height by the frame's ratio.
    expect(drawn[1]).toEqual([0, 0, 256, 192]);
    cameraRelease(session);
    expect(t.stop).toHaveBeenCalled();
    expect(await cameraCapture(session)).toEqual([]);
  });
});
