import { defineMessages, type MessageCatalog } from '../locale/messages';

/** The name a trust mark is announced by, in each Bloom language. A caller's `accessibilityLabel` still wins. */
export interface TrustBadgeMessages {
  /** "Trust level 2 of 4". */
  level: (level: number, max: number) => string;
}

export const TRUST_BADGE_MESSAGES: MessageCatalog<TrustBadgeMessages> =
  defineMessages<TrustBadgeMessages>('TRUST_BADGE_MESSAGES', {
    level: (level, max) => `Trust level ${level} of ${max}`,
  });
