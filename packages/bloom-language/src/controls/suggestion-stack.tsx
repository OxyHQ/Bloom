import {
  SuggestionStack as BloomSuggestionStack,
  type SuggestionStackProps,
} from '@oxy.so/bloom/suggestion-stack';

import { Node, type ViewModifiers } from '../node';
import { type ControlRenderer, defineControls } from './draw';
import { product } from './product';

/** The welcome deck: a greeting over a stack of suggestion cards that unfolds as the page scrolls (Bloom `suggestion-stack`). */
export type SuggestionStackKind = 'suggestionStack';

/** A card of the deck: its glyph (a character), its title and body, and the label of its action. */
export interface SuggestionCard {
  readonly id: string;
  readonly icon?: string;
  readonly title: string;
  readonly body: string;
  readonly actionLabel: string;
}

export type SuggestionStackOptions = Omit<
  SuggestionStackProps,
  'items' | 'style' | 'testID' | 'renderHeading' | 'renderSummary' | 'renderDetail' | 'topInset'
>;

/** Bloom `SuggestionStack`: the cards fold under the first and open, in order, as the page is scrolled. */
export type SuggestionStackView = ViewModifiers<SuggestionStackView>;

/**
 * Bloom `SuggestionStack` of `cards`: `greeting` (and `subtitle`) over the deck, `onSelect` the id of the card whose
 * action is pressed (or of the only card, pressed), `onReadingChange` whether the first card has scrolled away.
 */
export function SuggestionStack(
  cards: readonly SuggestionCard[],
  options: SuggestionStackOptions,
): SuggestionStackView {
  return new Node('suggestionStack', { items: cards, options }, []);
}

const SUGGESTION_STACK: Record<SuggestionStackKind, ControlRenderer> = {
  suggestionStack: product(BloomSuggestionStack),
};
defineControls(SUGGESTION_STACK);
