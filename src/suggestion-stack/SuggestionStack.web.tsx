import { useInsertionEffect, useRef, type CSSProperties } from 'react';
import { StyleSheet } from 'react-native';
import { Button } from '../button/index.web';
import { Card } from '../card';
import { useCardFill } from '../card/use-card-fill';
import { RiArrowRightSLine } from '../icons/remix/RiArrowRightSLine';
import { useScreenContext, useScreenViewport } from '../screen/context';
import { useTheme } from '../theme/use-theme';
import { installStackCSS } from './stack-css';
import type { SuggestionStackProps } from './types';

export function SuggestionStack({
  greeting,
  subtitle,
  items,
  onSelect,
  style,
  topInset,
  testID,
}: SuggestionStackProps) {
  const theme = useTheme();
  const fill = useCardFill();
  const screen = useScreenContext();
  const viewport = useScreenViewport();
  const stop = useRef<HTMLDivElement>(null);
  const firstAction = useRef<HTMLDivElement>(null);
  useInsertionEffect(installStackCSS, []);
  const first = items[0];
  const vars = {
    ...StyleSheet.flatten(style),
    '--deck-header': `${topInset ?? screen?.overlayHeaderHeight ?? 0}px`,
    '--deck-muted': theme.colors.textSecondary,
    '--deck-border': theme.colors.border,
    '--deck-fill': fill,
    color: theme.colors.text,
  } as CSSProperties;
  function open() {
    if (!first) return;
    if (items.length === 1) {
      onSelect(first.id);
      return;
    }
    // Native scrolling resolves the snap target. The first action receives keyboard focus.
    stop.current?.scrollIntoView({ block: 'start', behavior: 'instant' });
    firstAction.current
      ?.querySelector<HTMLElement>('button,[role=button]')
      ?.focus({ preventScroll: true });
  }
  return (
    <div
      className="bl-suggestion-deck"
      data-testid={testID}
      data-scroll-owner={viewport?.kind ?? 'document'}
      data-has-items={first ? '' : undefined}
      style={vars}
    >
      <div className="bl-suggestion-start" />
      <div className="bl-suggestion-column">
        <header className="bl-suggestion-heading">
          <h1>{greeting}</h1>
          {subtitle ? <p>{subtitle}</p> : null}
        </header>
        {first ? (
          <div className="bl-suggestion-stage">
            <div className="bl-suggestion-stop" ref={stop} aria-hidden="true" />
            <div className="bl-suggestion-list">
              {items.map((item, index) => (
                <article
                  className="bl-suggestion-item"
                  key={item.id}
                  data-testid={testID && `${testID}-card-${item.id}`}
                >
                  <Card
                    appearance="solid"
                    radius="radius-20"
                    elevation="none"
                    border="hairline"
                    style={cardStyle}
                  >
                    <div className="bl-suggestion-detail">
                      <span className="bl-suggestion-symbol" aria-hidden="true">
                        {item.icon}
                      </span>
                      <h2>{item.title}</h2>
                      <p className="bl-suggestion-body">{item.body}</p>
                      <div
                        className="bl-suggestion-action"
                        ref={index === 0 ? firstAction : undefined}
                      >
                        <Button
                          appearance="subtle"
                          size="sm"
                          trailingIcon={RiArrowRightSLine}
                          accessibilityLabel={item.actionLabel}
                          onPress={() => onSelect(item.id)}
                        >
                          {item.actionLabel}
                        </Button>
                      </div>
                    </div>
                  </Card>
                </article>
              ))}
              <button
                type="button"
                className="bl-suggestion-summary"
                onClick={open}
                aria-label={`${first.title}. ${first.body}`}
              >
                <span className="bl-suggestion-symbol" aria-hidden="true">
                  {first.icon}
                </span>
                <span className="bl-suggestion-lines">
                  <span className="bl-suggestion-summary-title">{first.title}</span>
                  <span className="bl-suggestion-preview">{first.body}</span>
                </span>
              </button>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}

const cardStyle = { padding: 0 } as const;
