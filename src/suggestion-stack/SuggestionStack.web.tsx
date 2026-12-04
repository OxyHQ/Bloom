import { useEffect, useInsertionEffect, useRef, type CSSProperties } from 'react';
import { StyleSheet } from 'react-native';
import { Button } from '../button/index.web';
import { useScreenContext, useScreenViewport } from '../screen/context';
import { Surface } from '../surface/index.web';
import { useTheme } from '../theme/use-theme';
import { installStackCSS } from './stack-css';
import type { SuggestionStackProps } from './types';

export function SuggestionStack({
  greeting,
  subtitle,
  items,
  onSelect,
  onReadingChange,
  renderHeading,
  renderSummary,
  renderDetail,
  style,
  topInset,
  testID,
}: SuggestionStackProps) {
  const theme = useTheme();
  const screen = useScreenContext();
  const viewport = useScreenViewport();
  const stop = useRef<HTMLDivElement>(null);
  const marker = useRef<HTMLDivElement>(null);
  const hasItems = items.length > 0;
  useEffect(() => {
    const node = marker.current;
    if (!node || !onReadingChange || !hasItems || typeof IntersectionObserver === 'undefined')
      return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry) return;
        onReadingChange(
          !entry.isIntersecting && entry.boundingClientRect.bottom <= (entry.rootBounds?.top ?? 0),
        );
      },
      {
        root: viewport?.kind === 'element' ? (viewport.scrollRef?.current as Element) : null,
      },
    );
    observer.observe(node);
    return () => {
      observer.disconnect();
      onReadingChange(false);
    };
  }, [onReadingChange, hasItems, viewport?.kind, viewport?.scrollRef]);

  const firstAction = useRef<HTMLDivElement>(null);
  const focusOnReveal = useRef<IntersectionObserver | null>(null);
  useEffect(() => () => focusOnReveal.current?.disconnect(), []);
  useInsertionEffect(installStackCSS, []);
  const vars = {
    ...StyleSheet.flatten(style),
    '--deck-header': `${topInset ?? screen?.overlayTopToolbarHeight ?? 0}px`,
    '--deck-muted': theme.colors.textSecondary,
    color: theme.colors.text,
  } as CSSProperties;
  function open() {
    const first = items[0];
    if (items.length === 1 && first) {
      onSelect(first.id);
      return;
    }
    // The Screen owns scrolling. Focusing the first action never scrolls past its heading.
    stop.current?.scrollIntoView({ block: 'start', behavior: 'instant' });
    const action = firstAction.current?.querySelector<HTMLElement>('button,[role=button]');
    if (!action) return;
    action.focus({ preventScroll: true });
    if (
      action.ownerDocument.activeElement === action ||
      typeof IntersectionObserver === 'undefined'
    )
      return;

    // A scroll timeline applies visibility at paint. The cover can still be the focused
    // element here; hand it off after that paint, only for this explicit activation.
    focusOnReveal.current?.disconnect();
    const observer = new IntersectionObserver(([entry]) => {
      observer.disconnect();
      focusOnReveal.current = null;
      if (!action.isConnected) return;
      if (entry?.isIntersecting) {
        action.focus({ preventScroll: true });
      } else {
        // With large text the action can be below the viewport. Start reading at the title.
        const title = firstAction.current?.querySelector<HTMLElement>('h2,[role=heading]');
        if (title) {
          title.tabIndex = -1;
          title.focus({ preventScroll: true });
        }
      }
    });
    focusOnReveal.current = observer;
    observer.observe(action);
  }
  return (
    <div
      className="bl-suggestion-deck"
      data-testid={testID}
      data-scroll-owner={viewport?.kind ?? 'document'}
      data-has-items={items.length ? '' : undefined}
      style={vars}
    >
      <div className="bl-suggestion-column">
        <header className="bl-suggestion-heading">
          {renderHeading ? (
            renderHeading()
          ) : (
            <>
              <h1>{greeting}</h1>
              {subtitle ? <p>{subtitle}</p> : null}
            </>
          )}
        </header>
        {items.length > 0 && (
          <div className="bl-suggestion-stage">
            <div className="bl-suggestion-marker" aria-hidden="true" ref={marker} />
            <div className="bl-suggestion-stop" ref={stop} aria-hidden="true" />
            <div className="bl-suggestion-list">
              {items.map((item, index) => {
                const select = () => onSelect(item.id);
                const summary = renderSummary ? (
                  renderSummary(item)
                ) : (
                  <>
                    <span className="bl-suggestion-symbol" aria-hidden="true">
                      {item.icon}
                    </span>
                    <span className="bl-suggestion-lines">
                      <strong>{item.title}</strong>
                      <span className="bl-suggestion-preview">{item.body}</span>
                    </span>
                  </>
                );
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
                      backdrop="surface"
                      role="article"
                      testID={testID && `${testID}-card-${item.id}`}
                    >
                      <div className="bl-suggestion-shell">
                        <div className="bl-suggestion-crop">
                          <div
                            className="bl-suggestion-detail"
                            ref={index === 0 ? firstAction : undefined}
                          >
                            {renderDetail ? (
                              renderDetail(item, select)
                            ) : (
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
                                    style={actionStyle}
                                  >
                                    {item.actionLabel}
                                  </Button>
                                </div>
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                      {index === 0 ? (
                        <button
                          className="bl-suggestion-summary"
                          type="button"
                          onClick={open}
                          aria-label={`${item.title}. ${item.body}`}
                        >
                          {summary}
                        </button>
                      ) : (
                        <div className="bl-suggestion-summary" aria-hidden="true">
                          {summary}
                        </div>
                      )}
                    </Surface>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
const actionStyle = {
  alignSelf: 'stretch',
  minHeight: 47,
  borderRadius: 32,
} as const;
