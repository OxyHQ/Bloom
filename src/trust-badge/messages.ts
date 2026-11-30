import { defineMessages, type MessageCatalog } from '../locale/messages';

/** The name a trust mark is announced by, in each Bloom language. A caller's `accessibilityLabel` still wins. */
export interface TrustBadgeMessages {
  /** "Trust level 72 of 100": the rounded score and its maximum. */
  score: (score: number, max: number) => string;
}

export const TRUST_BADGE_MESSAGES: MessageCatalog<TrustBadgeMessages> =
  defineMessages<TrustBadgeMessages>('TRUST_BADGE_MESSAGES', {
    score: (score, max) => `Trust level ${score} of ${max}`,
  });
