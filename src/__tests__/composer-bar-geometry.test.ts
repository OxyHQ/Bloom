import {
  CHAT_DISC_SIZE,
  CHAT_FIELD_RADIUS,
  CHAT_INSET,
  CONTROL_SIZE,
  chatFieldSlot,
  separatedChatFieldSlot,
} from '../chat-composer/bar-layout';
import { capsuleInset, outerDiscSize } from '../chat-composer/composer-bar.generated';

/**
 * One message bar has one geometry (ComposerBar.bloom): a control in the field's capsule is
 * CONTROL_SIZE, the capsule insets it by CHAT_INSET on every side, and a control docked outside the
 * capsule is the disc that is as high as the capsule. The two sizes used to be independent numbers
 * (36 and 44), which is how a bar's main button came out larger than its neighbours.
 */
describe('the message bar geometry', () => {
  it('derives the outside disc from the control and the inset it sits in', () => {
    expect(CHAT_DISC_SIZE).toBe(CONTROL_SIZE + 2 * capsuleInset);
    expect(CHAT_DISC_SIZE).toBe(outerDiscSize);
    expect(CHAT_INSET).toBe(capsuleInset);
  });

  it('makes the separated field exactly as high as the disc beside it, a circle at its ends', () => {
    expect(separatedChatFieldSlot.minHeight).toBe(CHAT_DISC_SIZE);
    // The slot's own padding keeps a single line of the 36pt control centred in that disc.
    expect(separatedChatFieldSlot.paddingVertical).toBe(CHAT_INSET);
    expect(chatFieldSlot.minHeight).toBe(CONTROL_SIZE);
    expect(CHAT_FIELD_RADIUS * 2).toBe(CHAT_DISC_SIZE);
  });
});
