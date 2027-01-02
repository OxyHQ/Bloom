import { useInsertionEffect, type CSSProperties } from 'react';
import { Button } from '../button/index.web';
import { useScreenContext } from '../screen/context';
import { flattenWebStyle } from '../styles/flatten-web-style';
import { Surface } from '../surface/index.web';
import { useTheme } from '../theme/use-theme';
import { installStackCSS } from './stack-css';
import { useStackScroll } from './use-stack-scroll.web';
import type { SuggestionStackProps } from './types';

export function SuggestionStack(props: SuggestionStackProps) {
  const {
    greeting,
    subtitle,
    items,
    onSelect,
    actionDisabled = false,
    renderHeading,
    renderSummary,
    renderDetail,
    style,
    topInset,
    testID,
    embedded,
    footer,
  } = props;
  const theme = useTheme();
  const screen = useScreenContext();
  const reserved = embedded || screen?.headerOverlays ? 0 : (screen?.topInset ?? 0);
  const inset = Math.max(
    reserved,
    topInset ?? (embedded ? 0 : (screen?.overlayHeaderHeight ?? screen?.topInset ?? 0)),
  );
  const foot = embedded ? 0 : (screen?.bottomInset ?? 0);
  useInsertionEffect(installStackCSS, []);
  const { deck, stage, firstDetail, owner, open, focusOnReveal, move } = useStackScroll(
    props,
    inset,
    foot,
  );
  const canExpand = items.length > 1 || footer != null || actionDisabled;
  const vars = {
    ...flattenWebStyle(style),
    '--deck-header': `${inset}px`,
    '--deck-home': `${reserved}px`,
    '--deck-foot': `${foot}px`,
    '--deck-muted': theme.colors.textSecondary,
    color: theme.colors.text,
  } as CSSProperties;
  function choose(id: string) {
    if (actionDisabled) return;
    move.current?.(false);
    onSelect(id);
  }
  return (
    <div
      className="bl-suggestion-deck"
      ref={deck}
      data-testid={testID}
      data-scroll-owner={owner}
      data-has-items={items.length ? '' : undefined}
      data-open={open ? '' : undefined}
      style={vars}
    >
      <div className="bl-suggestion-home" aria-hidden="true" />
      <div className="bl-suggestion-column">
        <header className="bl-suggestion-heading" inert={open}>
          {renderHeading?.() ?? (
            <>
              <h1>{greeting}</h1>
              {subtitle ? <p>{subtitle}</p> : null}
            </>
          )}
        </header>
        <div className="bl-suggestion-stage" ref={stage}>
          <div className="bl-suggestion-list">
            {items.map((item, index) => {
              const select = () => {
                if (open) choose(item.id);
              };
              return (
                <div
                  key={item.id}
                  className="bl-suggestion-item"
                  style={
                    {
                      '--deck-depth': Math.min(index, 2),
                      '--deck-row-end': index + 2,
                      zIndex: items.length - index,
                    } as CSSProperties
                  }
                >
                  <Surface
                    radius={24}
                    role="article"
                    testID={testID && `${testID}-card-${item.id}`}
                  >
                    <div
                      className="bl-suggestion-detail"
                      inert={!open}
                      ref={index === 0 ? firstDetail : undefined}
                    >
                      {renderDetail?.(item, select, {
                        hidden: !open,
                        focusOnReveal: index === 0 && focusOnReveal,
                        actionDisabled,
                      }) ?? (
                        <>
                          <div className="bl-suggestion-title">
                            <h2>{item.title}</h2>
                            <span aria-hidden="true">{item.icon}</span>
                          </div>
                          <p className="bl-suggestion-body">{item.body}</p>
                          <div className="bl-suggestion-action">
                            <Button
                              size="lg"
                              appearance="outline"
                              tone="neutral"
                              accessibilityLabel={item.actionLabel}
                              onPress={select}
                              disabled={actionDisabled}
                              style={actionStyle}
                            >
                              {item.actionLabel}
                            </Button>
                          </div>
                        </>
                      )}
                    </div>
                    {index === 0 && (
                      <button
                        className="bl-suggestion-summary"
                        type="button"
                        inert={open}
                        onClick={() => (canExpand ? move.current?.(true) : choose(item.id))}
                        aria-expanded={canExpand ? open : undefined}
                        aria-label={[item.title, item.body].filter(Boolean).join('. ')}
                      >
                        {renderSummary?.(item) ?? (
                          <>
                            <span className="bl-suggestion-symbol" aria-hidden="true">
                              {item.icon}
                            </span>
                            <span className="bl-suggestion-lines">
                              <strong>{item.title}</strong>
                              <span className="bl-suggestion-preview">{item.body}</span>
                            </span>
                          </>
                        )}
                      </button>
                    )}
                  </Surface>
                </div>
              );
            })}
          </div>
          {footer != null && (
            <div className="bl-suggestion-footer" inert={!open && items.length > 0}>
              {footer}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

const actionStyle = {
  alignSelf: 'stretch',
  minHeight: 47,
  borderRadius: 32,
} as const;
