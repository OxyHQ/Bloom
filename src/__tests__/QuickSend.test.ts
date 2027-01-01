import type { ComponentRef } from 'react';
import type { View } from 'react-native';
import { QuickHold, quickRecipients } from '../engagement-bar/quick-hold';
import { recipientLayout } from '../engagement-bar/recipient-layout';

const source = {} as ComponentRef<typeof View>;
const position = { x: 8, y: 16 };

it('keeps four distinct, named recipients in order with the original callbacks', () => {
  const original = jest.fn();
  const later = jest.fn();
  const person = { id: 'a', name: ' Alex ', onSend: original };
  const row = quickRecipients([
    { ...person, id: ' ' },
    { ...person, id: 'z', name: ' ' },
    person,
    { ...person, id: ' a ', onSend: later },
    ...['b', 'c', 'd', 'e'].map((id) => ({ ...person, id })),
  ]);
  person.onSend = later;
  expect(row.map((option) => option.id)).toEqual(['a', 'b', 'c', 'd']);
  expect(row[0]?.name).toBe('Alex');
  row[0]?.onSend();
  expect(original).toHaveBeenCalledTimes(1);
  expect(later).not.toHaveBeenCalled();
});

it('cancels drags released before a cold picker mounts, retaining an in-place lift', () => {
  const close = jest.fn();
  const hold = () => new QuickHold({ label: 'Send' }, source, position, undefined, close);
  const drag = hold();
  drag.pointer({ x: 80, y: 10 }, true);
  drag.dismiss();
  expect(drag.signal.aborted).toBe(true);
  const lift = hold();
  lift.pointer(position, true);
  expect(lift.signal.aborted).toBe(false);
  expect(close).toHaveBeenCalledTimes(1);
});

it('delivers at most once even on async rejection and exposes the failure to the host', async () => {
  const close = jest.fn();
  const onError = jest.fn();
  const error = new Error('unavailable');
  const send = jest.fn(async () => {
    throw error;
  });
  const hold = new QuickHold({ label: 'Send', onError }, source, undefined, undefined, close);
  hold.choose(send);
  hold.choose(send);
  await Promise.resolve();
  expect(close).toHaveBeenCalledTimes(1);
  expect(send).toHaveBeenCalledTimes(1);
  expect(onError).toHaveBeenCalledWith(error);
});

describe('safe-area placement', () => {
  const viewport = { width: 400, height: 640 };
  const safe = { left: 24, right: 12, top: 44, bottom: 24 };
  const trigger = { x: 100, y: 160, width: 32, height: 32 };
  it('aligns the leading 48px target in both directions', () => {
    const left = recipientLayout(trigger, 4, viewport, safe, false);
    const right = recipientLayout({ ...trigger, x: 268 }, 4, viewport, safe, true);
    expect(left).toEqual({ start: 84, top: 90, width: 232, height: 64 });
    expect(right).toEqual(left);
  });
  it('flips below the notch, clamps to edges and wraps without shrinking targets', () => {
    const narrow = { width: 204, height: 640 };
    const nearTop = recipientLayout({ ...trigger, x: 2, y: 44 }, 4, narrow, safe, false);
    expect(nearTop).toEqual({ start: 34, top: 82, width: 120, height: 120 });
    const atRight = recipientLayout({ ...trigger, x: 360 }, 4, viewport, safe, false);
    expect(atRight.start + atRight.width).toBe(viewport.width - safe.right - 10);
  });
});
