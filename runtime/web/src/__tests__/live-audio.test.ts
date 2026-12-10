/** @jest-environment jsdom */
// A live audio room on the DOM (`live-audio.ts`, LiveAudio.bloom's externs): livekit-client loaded only when a room is joined, every
// remote audio track played through an `<audio>` of its own, the states told after the call and `disconnected` once and last, the
// microphone published only when asked, and leaving (or the task's signal ending) disconnecting the room.

import {
  liveAudioLeave,
  liveAudioMicrophone,
  liveAudioOpen,
  liveAudioState,
  setLiveKitLoader,
} from '../live-audio';

type Listener = (...args: never[]) => void;

/** livekit-client's `Room` as the test drives it: each instance kept, its events fired by hand. */
class FakeRoom {
  static made: FakeRoom[] = [];
  static refuseMicrophone: string | null = null;
  listeners = new Map<string, Listener[]>();
  state = 'disconnected';
  remoteParticipants = new Map<string, { identity: string }>();
  connected: { url: string; token: string } | null = null;
  disconnects = 0;
  microphone: boolean[] = [];
  localParticipant = {
    identity: 'me',
    setMicrophoneEnabled: (on: boolean) => {
      if (FakeRoom.refuseMicrophone) {
        const error = new Error('no');
        error.name = FakeRoom.refuseMicrophone;
        return Promise.reject(error);
      }
      this.microphone.push(on);
      return Promise.resolve();
    },
  };
  constructor(readonly options: object) {
    FakeRoom.made.push(this);
  }
  on(event: string, listener: Listener): this {
    this.listeners.set(event, [...(this.listeners.get(event) ?? []), listener]);
    return this;
  }
  emit(event: string, ...args: unknown[]) {
    for (const listener of this.listeners.get(event) ?? [])
      (listener as (...a: unknown[]) => void)(...args);
  }
  connect(url: string, token: string) {
    this.connected = { url, token };
    return Promise.resolve();
  }
  disconnect() {
    this.disconnects++;
    return Promise.resolve();
  }
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

let loads = 0;
beforeEach(() => {
  FakeRoom.made = [];
  FakeRoom.refuseMicrophone = null;
  loads = 0;
  setLiveKitLoader(() => {
    loads++;
    return Promise.resolve(FakeRoom as never);
  });
});

afterAll(() => setLiveKitLoader(null));

function open(signal?: AbortSignal) {
  const told = {
    states: [] as string[],
    people: [] as string[][],
    speakers: [] as string[][],
    errors: [] as string[],
  };
  const session = liveAudioOpen(
    'wss://lk.example',
    'tok',
    signal,
    (state) => told.states.push(state),
    (people) => told.people.push(people),
    (speakers) => told.speakers.push(speakers),
    (error) => told.errors.push(error),
  );
  return { session, told };
}

test('livekit-client is loaded only when a room is joined, and the room connects with the URL and token', async () => {
  expect(loads).toBe(0);
  const { told } = open();
  // Nothing is told inside the call.
  expect(told.states).toEqual([]);
  await flush();
  expect(loads).toBe(1);
  const room = FakeRoom.made[0];
  expect(room?.options).toEqual({ adaptiveStream: true, dynacast: true });
  expect(room?.connected).toEqual({ url: 'wss://lk.example', token: 'tok' });
  expect(told.states).toEqual(['connecting']);
});

test('the states, the people and the speakers reach their closures; disconnected is told once and last', async () => {
  const { session, told } = open();
  await flush();
  const room = FakeRoom.made[0] as FakeRoom;
  room.state = 'connected';
  room.remoteParticipants.set('a', { identity: 'alice' });
  room.emit('connected');
  expect(told.states).toEqual(['connecting', 'connected']);
  expect(told.people).toEqual([['alice']]);
  room.remoteParticipants.set('b', { identity: 'bob' });
  room.emit('participantConnected');
  expect(told.people[told.people.length - 1]).toEqual(['alice', 'bob']);
  room.emit('activeSpeakersChanged', [{ identity: 'bob' }, { identity: 'alice' }]);
  expect(told.speakers).toEqual([['bob', 'alice']]);
  room.emit('reconnecting');
  room.emit('reconnected');
  expect(liveAudioState(session)).toBe('connected');
  room.emit('disconnected');
  room.emit('disconnected');
  expect(told.states).toEqual([
    'connecting',
    'connected',
    'reconnecting',
    'connected',
    'disconnected',
  ]);
  expect(liveAudioState(session)).toBe('disconnected');
});

test('a remote audio track plays through an element of its own, removed when it goes', async () => {
  const { session } = open();
  await flush();
  const room = FakeRoom.made[0] as FakeRoom;
  const element = document.createElement('audio');
  let detached = 0;
  const track = {
    kind: 'audio',
    sid: 't1',
    attach: () => element,
    detach: () => {
      detached++;
      return [element];
    },
  };
  room.emit('trackSubscribed', {
    kind: 'video',
    sid: 'v',
    attach: () => document.createElement('video'),
  });
  room.emit('trackSubscribed', track);
  expect(session.audio.get('t1')).toBe(element);
  expect(session.audio.size).toBe(1);
  room.emit('trackUnsubscribed', track);
  expect(detached).toBe(1);
  expect(session.audio.size).toBe(0);
});

test('the microphone is published only when asked, and only once connected; a refusal says denied', async () => {
  const { session } = open();
  expect(await liveAudioMicrophone(session, true)).toBe('unavailable');
  await flush();
  const room = FakeRoom.made[0] as FakeRoom;
  expect(room.microphone).toEqual([]);
  room.emit('connected');
  expect(await liveAudioMicrophone(session, true)).toBe('on');
  expect(await liveAudioMicrophone(session, false)).toBe('off');
  expect(room.microphone).toEqual([true, false]);
  FakeRoom.refuseMicrophone = 'NotAllowedError';
  expect(await liveAudioMicrophone(session, true)).toBe('denied');
  FakeRoom.refuseMicrophone = 'NotFoundError';
  expect(await liveAudioMicrophone(session, true)).toBe('unavailable');
});

test('leaving disconnects the room, stops its audio and tells disconnected once, after the call', async () => {
  const { session, told } = open();
  await flush();
  const room = FakeRoom.made[0] as FakeRoom;
  room.emit('connected');
  const element = document.createElement('audio');
  element.pause = () => {};
  document.body.append(element);
  room.emit('trackSubscribed', {
    kind: 'audio',
    sid: 't',
    attach: () => element,
    detach: () => [element],
  });
  liveAudioLeave(session);
  liveAudioLeave(session);
  expect(room.disconnects).toBe(1);
  expect(element.isConnected).toBe(false);
  expect(liveAudioState(session)).toBe('disconnected');
  expect(told.states).toEqual(['connecting', 'connected']);
  await flush();
  room.emit('disconnected');
  expect(told.states).toEqual(['connecting', 'connected', 'disconnected']);
  expect(await liveAudioMicrophone(session, true)).toBe('unavailable');
});

test('a room left before livekit-client arrives never connects; a signal that ends leaves it', async () => {
  const early = open();
  liveAudioLeave(early.session);
  await flush();
  expect(FakeRoom.made).toEqual([]);
  expect(early.told.states).toEqual(['disconnected']);

  const controller = new AbortController();
  const late = open(controller.signal);
  await flush();
  controller.abort();
  await flush();
  expect(FakeRoom.made[0]?.disconnects).toBe(1);
  expect(late.told.states).toEqual(['connecting', 'disconnected']);

  const aborted = new AbortController();
  aborted.abort();
  const never = open(aborted.signal);
  await flush();
  // The two rooms above loaded it; one whose signal had already ended does not.
  expect(loads).toBe(2);
  expect(never.told.states).toEqual(['disconnected']);
});

test('a connection that fails says why and ends', async () => {
  setLiveKitLoader(() =>
    Promise.resolve(
      class extends FakeRoom {
        connect() {
          return Promise.reject(new Error('could not establish signal connection'));
        }
      } as never,
    ),
  );
  const { told } = open();
  await flush();
  await flush();
  expect(told.errors).toEqual(['could not establish signal connection']);
  expect(told.states).toEqual(['connecting', 'disconnected']);
});
