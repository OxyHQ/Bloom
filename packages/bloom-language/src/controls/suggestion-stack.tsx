import {
  SuggestionStack as BloomSuggestionStack,
  type SuggestionStackProps,
} from '@oxy.so/bloom/suggestion-stack';

import { type Child, Node, type ViewModifiers } from '../node';
import { type ControlRenderer, defineControls } from './draw';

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
> & {
  /** The greeting's own view, in place of the greeting and subtitle. */
  readonly heading?: () => Child;
  /** A card's cover, in place of its glyph, title and body. */
  readonly summary?: (card: SuggestionCard) => Child;
  /** An open card, in place of its title, body and action; `select` is the action's press. */
  readonly detail?: (card: SuggestionCard, select: () => void) => Child;
};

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
  suggestionStack: (d) => {
    const { items, options } = d.node.props as {
      items: readonly SuggestionCard[];
      options: SuggestionStackOptions;
    };
    const { heading, summary, detail, ...rest } = options;
    const props = d.props();
    Object.assign(props, {
      ...rest,
      items,
      renderHeading: heading && (() => d.render(heading())),
      renderSummary: summary && ((item: SuggestionCard) => d.render(summary(item))),
      renderDetail:
        detail && ((item: SuggestionCard, select: () => void) => d.render(detail(item, select))),
    });
    return d.component(BloomSuggestionStack, props);
  },
};
defineControls(SUGGESTION_STACK);
