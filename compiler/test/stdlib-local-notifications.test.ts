/**
 * `Notifications`' local notifications on the web (`stdlib/Bloom/local-notifications.ts`): a page cannot schedule one, so only one
 * due now is shown (through the app's worker where it has one, else the page's own `Notification`) once the person allowed
 * notifications, and every other trigger gives no id. A tap on the page's own reaches `onOpen` through the DOM runtime
 * (`notificationOpened`), mocked here with the worker's registration.
 */
const registration: { current: unknown } = { current: undefined };
const opened: { data: unknown; href: string | null }[] = [];
jest.mock('@oxy.so/bloom-language/dom', () => ({
  serviceWorkerRegistration: async () => registration.current,
  notificationOpened: (data: unknown, href: string | null) => opened.push({ data, href }),
}));

import {
  localNotificationCancel,
  localNotificationSchedule,
  localNotificationsCancelAll,
  localNotificationsPending,
} from '../../stdlib/Bloom/local-notifications';

const g = globalThis as Record<string, unknown>;

/** The page's `Notification`: each one made, with what the person allowed. */
class FakeNotification {
  static permission = 'granted';
  static made: FakeNotification[] = [];
  onclick: ((event: Event) => void) | null = null;
  closed = false;
  constructor(
    readonly title: string,
    readonly options: NotificationOptions,
  ) {
    FakeNotification.made.push(this);
  }
  close() {
    this.closed = true;
  }
}

beforeEach(() => {
  FakeNotification.permission = 'granted';
  FakeNotification.made = [];
  opened.length = 0;
  registration.current = undefined;
  g.Notification = FakeNotification;
  g.document = { baseURI: 'https://app.example/base/' };
});

afterEach(() => {
  delete g.Notification;
  delete g.document;
});

test('one due now is shown by the page, and its tap reaches onOpen at the data’s path under the base', async () => {
  const id = await localNotificationSchedule('Viewing', 'At 10:00', { path: '/viewings/42' }, 0, 0);
  expect(id).not.toBe('');
  const [shown] = FakeNotification.made;
  expect(shown?.title).toBe('Viewing');
  expect(shown?.options).toEqual({ body: 'At 10:00', data: { path: '/viewings/42' }, tag: id });
  shown?.onclick?.({ preventDefault() {} } as Event);
  expect(shown?.closed).toBe(true);
  expect(opened).toEqual([{ data: { path: '/viewings/42' }, href: '/base/viewings/42' }]);
});

test('a date that has passed is due now; the worker shows it where the app has one', async () => {
  const showNotification = jest.fn(async () => {});
  registration.current = { showNotification };
  const id = await localNotificationSchedule('T', 'B', { a: '1' }, Date.now() - 1000, 0);
  expect(id).not.toBe('');
  expect(showNotification).toHaveBeenCalledWith('T', { body: 'B', data: { a: '1' }, tag: id });
  expect(FakeNotification.made).toHaveLength(0);
});

test('nothing for later, nothing repeating, nothing without permission or a Notification, nothing when the browser refuses', async () => {
  expect(await localNotificationSchedule('T', 'B', {}, Date.now() + 60_000, 0)).toBe('');
  expect(await localNotificationSchedule('T', 'B', {}, Date.now() + 60_000, 3600)).toBe('');
  FakeNotification.permission = 'default';
  expect(await localNotificationSchedule('T', 'B', {}, 0, 0)).toBe('');
  FakeNotification.permission = 'granted';
  g.Notification = class {
    static permission = 'granted';
    constructor() {
      throw new TypeError('Illegal constructor');
    }
  };
  expect(await localNotificationSchedule('T', 'B', {}, 0, 0)).toBe('');
  delete g.Notification;
  expect(await localNotificationSchedule('T', 'B', {}, 0, 0)).toBe('');
  expect(FakeNotification.made).toHaveLength(0);
});

test('the web keeps none for later: the pending list is empty and cancelling does nothing', async () => {
  expect(await localNotificationsPending()).toEqual([]);
  await localNotificationCancel('x');
  await localNotificationsCancelAll();
  expect(await localNotificationsPending()).toEqual([]);
});
